import "server-only";

import { NonRetriableError } from "inngest";
import { inngest } from "@/inngest/client";
import prisma from "@/lib/db";
import { Prisma } from "@/lib/generated/prisma/client";
import { NodeType } from "@/lib/generated/prisma/enums";
import { SafeFetchError } from "@/lib/safe-fetch";
import { feedErrorMessage, fetchFeed } from "@/features/rss/feed";
import { toArticle, type ParsedItem } from "@/features/rss/parse";
import { MAX_FEEDS, MAX_RUNS_PER_CHECK, parseFeedUrls, toRssTriggerData } from "@/features/rss/config";
import { MINUTE, checkEvent, feedKey, seenScope, type FeedState, type FeedStates } from "./state";

/*
 * RSS Trigger polling. Each trigger runs its own chain of delayed "rss/check.due" events:
 * one check, then the next is queued. Nothing runs for workflows without RSS triggers,
 * and a check is a single Inngest step.
 *
 * Duplicate runs are prevented four ways: one check per trigger at a time (concurrency key),
 * only the check the trigger expects may run (the slot), every article started is recorded
 * per feed (rss_seen_item), and run events carry an id Inngest de-duplicates for 24 hours.
 */

const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** A backlog (more new articles than one check starts) is worked off this soon. */
const BACKLOG_DELAY = 5 * MINUTE;
/** A feed's own cache lifetime is honoured up to this long. */
const MAX_FRESH_FOR = HOUR;
/** Retry-After and error backoff wait at most this long. */
const MAX_WAIT = DAY;
/** Dated articles published this long before the trigger started watching are old news. */
const BASELINE_GRACE = 15 * MINUTE;
/** Articles older than this never start runs, even when a feed brings them back. */
const MAX_ARTICLE_AGE = 30 * DAY;
/** Recorded articles that left the feed are forgotten after this long. */
const KEEP_SEEN = 90 * DAY;
/** Run events are sent in requests of about this size. */
const SEND_BATCH_CHARS = 200_000;

type Candidate = { feed: string; scope: string; item: ParsedItem; order: number; time: number | null; also: { scope: string; keys: string[] }[] };

const dateOf = (item: ParsedItem) => {
    const time = Date.parse(item.published ?? item.updated ?? "");
    return Number.isNaN(time) ? null : time;
};

const remember = async (rows: { scope: string; key: string }[]) => {
    if (rows.length) await prisma.rssSeenItem.createMany({ data: rows, skipDuplicates: true });
};

async function seenKeys(scope: string, keys: string[]) {
    if (!keys.length) return new Set<string>();
    const rows = await prisma.rssSeenItem.findMany({ where: { scope, key: { in: keys } }, select: { key: true } });
    return new Set(rows.map((row) => row.key));
}

/** Forgets a trigger that no longer exists. */
async function forget(nodeId: string) {
    await prisma.rssSeenItem.deleteMany({ where: { scope: { startsWith: `${nodeId}:` } } });
    await prisma.rssTriggerState.deleteMany({ where: { nodeId } });
}

async function sendInBatches(events: { id: string; name: string; data: Record<string, unknown> }[]) {
    let batch: typeof events = [];
    let size = 0;
    for (const event of events) {
        const length = JSON.stringify(event).length;
        if (batch.length && size + length > SEND_BATCH_CHARS) {
            await inngest.send(batch);
            batch = [];
            size = 0;
        }
        batch.push(event);
        size += length;
    }
    if (batch.length) await inngest.send(batch);
}

/** Reads the trigger's feeds, starts a run for each new article and queues the next check. */
export async function checkRssFeeds(nodeId: string, slot: number) {
    const node = await prisma.node.findUnique({
        where: { id: nodeId },
        select: { type: true, data: true, workflowId: true, workflow: { select: { name: true, user: { select: { banned: true } } } } },
    });
    if (!node || node.type !== NodeType.RSS_TRIGGER) {
        await forget(nodeId);
        return { stopped: "The trigger was removed" };
    }
    const state = await prisma.rssTriggerState.findUnique({ where: { nodeId } });
    // Saving the workflow can start a fresh chain; this older one then ends here.
    if (!state || Number(state.slot) !== slot) return { stopped: "A newer check replaced this one" };

    const config = toRssTriggerData(node.data as Record<string, unknown>);
    const urls = parseFeedUrls(config.feedUrls).slice(0, MAX_FEEDS);
    const interval = config.interval * MINUTE;
    const now = Date.now();

    // A banned owner's feeds are not read. The checks go on, so after an unban
    // the articles published meanwhile start their runs, as the Sheets trigger's rows do.
    if (node.workflow.user.banned) {
        const next = Math.ceil((now + interval) / 1000) * 1000;
        await inngest.send(checkEvent(nodeId, next));
        await prisma.rssTriggerState.updateMany({ where: { nodeId, slot: BigInt(slot) }, data: { slot: BigInt(next) } });
        return { paused: "The workflow's owner is banned", next: new Date(next).toISOString() };
    }

    const previous = (state.feeds ?? {}) as FeedStates;
    const feeds: FeedStates = {};
    for (const url of urls) {
        const key = feedKey(url);
        feeds[key] = previous[key]?.url === url ? { ...previous[key] } : { url };
    }
    // A feed taken out of the node takes its history with it.
    const removed = Object.keys(previous).filter((key) => !feeds[key]);
    if (removed.length) await prisma.rssSeenItem.deleteMany({ where: { scope: { in: removed.map((key) => seenScope(nodeId, key)) } } });

    if (!urls.length) {
        await prisma.rssTriggerState.updateMany({
            where: { nodeId, slot: BigInt(slot) },
            data: { slot: BigInt(0), feeds: {}, lastCheckedAt: new Date(now), lastError: "The trigger has no feeds." },
        });
        return { stopped: "The trigger has no feeds" };
    }

    const fresh: Candidate[] = [];
    await Promise.all(Object.entries(feeds).map(async ([key, feed]) => {
        if (feed.notBefore && feed.notBefore > now) return;
        const scope = seenScope(nodeId, key);
        try {
            const result = await fetchFeed(feed.resolved ?? feed.url, { etag: feed.etag, lastModified: feed.lastModified });
            const freshFor = Math.min(result.cache.freshForMs ?? 0, MAX_FRESH_FOR);
            Object.assign(feed, { checkedAt: now, error: undefined, failures: 0, notBefore: freshFor > 0 ? now + freshFor : undefined });
            if (result.status === "not-modified") return;

            const items = result.feed.items;
            Object.assign(feed, {
                etag: result.cache.etag,
                lastModified: result.cache.lastModified,
                resolved: result.discoveredFrom ? result.url : feed.resolved,
                title: result.feed.info.title,
            });
            const newest = items
                .map((item, order) => ({ item, order, time: dateOf(item) }))
                .sort((a, b) => (b.time ?? Number.NEGATIVE_INFINITY) - (a.time ?? Number.NEGATIVE_INFINITY) || a.order - b.order)[0]?.item;
            feed.newest = newest ? { guid: newest.guid, title: newest.title, link: newest.link, published: newest.published ?? newest.updated } : feed.newest;

            if (!feed.baselineAt) {
                // First read: what is already in the feed is old news.
                await remember(items.flatMap((item) => item.keys.map((itemKey) => ({ scope, key: itemKey }))));
                feed.baselineAt = now;
                return;
            }

            const seen = await seenKeys(scope, items.flatMap((item) => item.keys));
            const old: ParsedItem[] = [];
            items.forEach((item, order) => {
                if (item.keys.some((itemKey) => seen.has(itemKey))) return;
                const time = dateOf(item);
                // A dated article from before the trigger started watching, or a month old, is not news.
                if (time !== null && (time < feed.baselineAt! - BASELINE_GRACE || time < now - MAX_ARTICLE_AGE)) old.push(item);
                else fresh.push({ feed: key, scope, item, order, time, also: [] });
            });
            await remember(old.flatMap((item) => item.keys.map((itemKey) => ({ scope, key: itemKey }))));

            if (!feed.prunedAt || now - feed.prunedAt > DAY) {
                await prisma.rssSeenItem.deleteMany({
                    where: { scope, createdAt: { lt: new Date(now - KEEP_SEEN) }, key: { notIn: items.flatMap((item) => item.keys) } },
                });
                feed.prunedAt = now;
            }
        } catch (error) {
            const failures = (feed.failures ?? 0) + 1;
            const retryAfter = error instanceof SafeFetchError ? error.retryAfterMs ?? 0 : 0;
            // From the second failure in a row, wait longer each time: 2, 4, 8... intervals, up to a day.
            const backoff = failures > 1 ? interval * 2 ** Math.min(failures - 1, 8) : 0;
            Object.assign(feed, {
                checkedAt: now,
                failures,
                error: feedErrorMessage(error),
                notBefore: Math.max(retryAfter, backoff) > 0 ? now + Math.min(Math.max(retryAfter, backoff), MAX_WAIT) : undefined,
                // A found feed that disappeared: look on the page again next time.
                resolved: error instanceof SafeFetchError && (error.status === 404 || error.status === 410) ? undefined : feed.resolved,
            });
        }
    }));

    // Oldest first, so runs happen in publishing order. Undated articles go last, oldest
    // (lowest in the feed) first. The same article in two feeds starts one run.
    fresh.sort((a, b) => {
        if (a.time !== null && b.time !== null) return a.time - b.time || b.order - a.order;
        if (a.time === null && b.time === null) return b.order - a.order;
        return a.time === null ? 1 : -1;
    });
    const runs: Candidate[] = [];
    const byKey = new Map<string, Candidate>();
    for (const candidate of fresh) {
        const twin = candidate.item.keys.map((itemKey) => byKey.get(itemKey)).find(Boolean);
        if (twin) {
            twin.also.push({ scope: candidate.scope, keys: candidate.item.keys });
            continue;
        }
        candidate.item.keys.forEach((itemKey) => byKey.set(itemKey, candidate));
        runs.push(candidate);
    }
    const batch = runs.slice(0, MAX_RUNS_PER_CHECK);
    const waiting = runs.slice(MAX_RUNS_PER_CHECK);

    if (batch.length) {
        await sendInBatches(batch.map((run) => ({
            // The id stops a second run if recording the article below fails and a later check finds it again.
            id: `rss-${nodeId}-${run.feed}-${run.item.key}`,
            name: "workflow/execute",
            data: {
                workflowId: node.workflowId,
                triggerNodeId: nodeId,
                // Shown in the Inngest run input, to tell where a run came from.
                source: { trigger: "RSS", workflow: node.workflow.name, feed: run.item.feed.title, article: run.item.title },
                initialData: { [config.variableName]: toArticle(run.item) },
            },
        })));
        await remember(batch.flatMap((run) => [{ scope: run.scope, keys: run.item.keys }, ...run.also])
            .flatMap(({ scope, keys }) => keys.map((key) => ({ scope, key }))));
    }
    // Articles left for the next check need a full read, not "not modified".
    for (const run of waiting) Object.assign(feeds[run.feed], { etag: undefined, lastModified: undefined, notBefore: undefined });

    const earliest = Math.min(...Object.values(feeds).map((feed: FeedState) => feed.notBefore ?? 0));
    const wanted = waiting.length ? now + BACKLOG_DELAY : Math.max(now + interval, earliest);
    // Whole seconds, so a retry of this step queues the same event id.
    const next = Math.ceil(Math.min(wanted, now + MAX_WAIT) / 1000) * 1000;
    // Queue the next check before moving the slot: if saving fails, a retry finds the slot
    // unchanged and runs again, and the extra event is ignored as a stale slot.
    await inngest.send(checkEvent(nodeId, next));

    const failing = Object.values(feeds).filter((feed) => feed.error);
    const saved = await prisma.rssTriggerState.updateMany({
        where: { nodeId, slot: BigInt(slot) },
        data: {
            slot: BigInt(next),
            feeds: JSON.parse(JSON.stringify(feeds)) as Prisma.InputJsonValue,
            lastCheckedAt: new Date(now),
            lastError: failing.length
                ? `${failing.length === urls.length ? "No feed" : `${failing.length} of ${urls.length} feeds`} could be read. ${failing[0].error}`
                : null,
        },
    });

    return {
        started: batch.length,
        waiting: waiting.length,
        failing: failing.length,
        next: new Date(next).toISOString(),
        ...(saved.count ? {} : { replaced: "The workflow was saved during this check; the new check takes over." }),
    };
}

export const checkRssTriggers = inngest.createFunction(
    {
        id: "check-rss-trigger",
        name: "RSS trigger: check feeds",
        triggers: { event: "rss/check.due" },
        // One check per trigger at a time; different triggers check in parallel.
        concurrency: { key: "event.data.nodeId", limit: 1 },
        retries: 3,
    },
    async ({ event, step }) => {
        const nodeId = typeof event.data?.nodeId === "string" ? event.data.nodeId : "";
        const slot = Number(event.data?.slot);
        if (!nodeId || !Number.isSafeInteger(slot) || slot <= 0) throw new NonRetriableError("nodeId and slot are required");
        return step.run("check-feeds", () => checkRssFeeds(nodeId, slot));
    },
);
