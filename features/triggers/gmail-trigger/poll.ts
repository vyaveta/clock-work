import "server-only";

import { NonRetriableError } from "inngest";
import { inngest } from "@/inngest/client";
import prisma from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma/client";
import { NodeType } from "@/lib/generated/prisma/enums";
import { GMAIL_READ_SCOPE } from "@/features/executions/components/google-sheets/scope";
import { getGoogleAccessToken } from "@/features/google/access-token";
import { MAX_RUNS_PER_CHECK, buildSearch, gmailTriggerProblem, parseSenders, senderMatches, toGmailTriggerData } from "./config";
import { GmailApiError, getMessage, listMessageIds } from "./gmail-api";
import { parseMessage, type GmailEmail, type GmailMessage } from "./parse";
import { MINUTE, checkEvent, watchKey, type SeenMessage } from "./state";

/*
 * Gmail trigger polling. Each trigger runs its own chain of delayed "gmail/check.due" events:
 * one check, then the next is queued. Nothing runs for workflows without a Gmail trigger, and a
 * check is a single Inngest step. A check asks Gmail for the mail that matches the filters and
 * arrived since the last check (a list costs Gmail's quota almost nothing), then reads only the
 * messages it has not seen.
 *
 * Duplicate runs are prevented four ways: one check per trigger at a time (concurrency key), only
 * the check the trigger expects may run (the slot), every message dealt with is remembered
 * (gmail_trigger_state.seen), and run events carry an id Inngest de-duplicates for 24 hours.
 */

const HOUR = 60 * MINUTE;
/** A backlog (more new mail than one check starts) is worked off this soon. */
const BACKLOG_DELAY = MINUTE;
/** A search looks back this far before the last check, for mail Gmail was slow to list. */
const OVERLAP = 30 * MINUTE;
/** Pages of 100 ids one check lists. Gmail lists the newest first, so mail beyond this many in one window is missed. */
const LIST_PAGES = 10;
/** Messages downloaded per check, so a busy mailbox stays far below Gmail's per-user quota. */
const MAX_FETCH = 25;
/** More runs than this in an hour pause the trigger until some time has passed, e.g. when someone floods the inbox. */
export const MAX_RUNS_PER_HOUR = 100;
/** Failures and long intervals never wait longer than this. */
const MAX_WAIT = 6 * HOUR;
const MAX_SEEN = 2000;
/** Run events are sent in requests of about this size. */
const SEND_BATCH_CHARS = 200_000;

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

const seenFrom = (value: unknown): SeenMessage[] =>
    Array.isArray(value)
        ? value.filter((entry): entry is SeenMessage => !!entry && typeof entry.id === "string" && Number.isFinite(entry.at))
        : [];

/** Reads the mailbox for the trigger, starts a run for each new email that matches, and queues the next check. */
export async function checkGmailTrigger(nodeId: string, slot: number) {
    const node = await prisma.node.findUnique({
        where: { id: nodeId },
        select: { type: true, data: true, workflowId: true, workflow: { select: { name: true, userId: true, user: { select: { banned: true } } } } },
    });
    if (!node || node.type !== NodeType.GMAIL_TRIGGER) {
        await prisma.gmailTriggerState.deleteMany({ where: { nodeId } });
        return { stopped: "The trigger was removed" };
    }
    const state = await prisma.gmailTriggerState.findUnique({ where: { nodeId } });
    // Saving the workflow can start a fresh chain; this older one then ends here.
    if (!state || Number(state.slot) !== slot) return { stopped: "A newer check replaced this one" };

    const config = toGmailTriggerData(node.data as Record<string, unknown>);
    const interval = config.interval * MINUTE;
    const now = Date.now();
    const key = watchKey(config);

    /** Queues the next check before moving the slot: if saving fails, a retry finds the slot unchanged and runs again, and the extra event is ignored as a stale slot. */
    const schedule = async (wanted: number, data: Prisma.GmailTriggerStateUpdateManyMutationInput) => {
        // Whole seconds, so a retry of this step queues the same event id.
        const next = Math.ceil(Math.min(wanted, now + MAX_WAIT) / 1000) * 1000;
        await inngest.send(checkEvent(nodeId, next));
        const saved = await prisma.gmailTriggerState.updateMany({ where: { nodeId, slot: BigInt(slot) }, data: { ...data, slot: BigInt(next) } });
        return { next: new Date(next).toISOString(), ...(saved.count ? {} : { replaced: "The workflow was saved during this check; the new check takes over." }) };
    };

    // A banned owner's mail is not read. The checks go on, so after an unban the mail that arrived meanwhile starts its runs.
    if (node.workflow.user.banned) return { paused: "The workflow's owner is banned", ...await schedule(now + interval, {}) };

    const problem = gmailTriggerProblem(config);
    if (problem) {
        return { stopped: problem.message, ...await schedule(now + interval, { lastCheckedAt: new Date(now), lastError: problem.message }) };
    }

    // Watching something new: only mail from now on counts.
    if (state.query !== key) {
        return {
            watching: "from now on",
            ...await schedule(now + interval, { query: key, since: BigInt(now), checkpoint: BigInt(now), seen: [], failures: 0, lastCheckedAt: new Date(now), lastError: null }),
        };
    }

    const since = Number(state.since);
    const checkpoint = Number(state.checkpoint);
    const seen = seenFrom(state.seen);

    try {
        const token = await getGoogleAccessToken(node.workflow.userId, GMAIL_READ_SCOPE, "Connect Google and allow reading email in the Gmail trigger.");

        const startedLastHour = await prisma.execution.count({
            where: { workflowId: node.workflowId, triggerType: NodeType.GMAIL_TRIGGER, startedAt: { gte: new Date(now - HOUR) } },
        });
        const room = Math.max(0, Math.min(MAX_RUNS_PER_CHECK, MAX_RUNS_PER_HOUR - startedLastHour));

        const searchFrom = Math.max(since, checkpoint - OVERLAP);
        const listedAt = Date.now();
        const { ids, more } = await listMessageIds(token, `${buildSearch(config)} after:${Math.max(0, Math.floor(searchFrom / 1000) - 1)}`, { pages: LIST_PAGES });
        const known = new Set(seen.map((entry) => entry.id));
        // Gmail lists the newest first; the oldest email starts its run first.
        const fresh = ids.filter((id) => !known.has(id)).reverse();

        const senders = parseSenders(config.mailFrom).valid;
        const examined: SeenMessage[] = [];
        const runs: { email: GmailEmail; received: number }[] = [];
        let downloaded = 0;
        let backlog = false;
        for (const id of fresh) {
            if (runs.length >= room || downloaded >= MAX_FETCH) {
                backlog = true;
                break;
            }
            downloaded++;
            let message: GmailMessage;
            try {
                message = await getMessage(token, id);
            } catch (error) {
                // Deleted since the list was made.
                if (error instanceof GmailApiError && error.status === 404) {
                    examined.push({ id, at: now });
                    continue;
                }
                throw error;
            }
            const { email, received, automatic } = parseMessage(message);
            examined.push({ id, at: received || now });
            // Mail from before the trigger started watching, from someone else, or sent by a machine that answers by itself is not for this trigger.
            if (received < since || !senderMatches(email.fromEmail, senders) || (config.skipAutomatic && automatic)) continue;
            runs.push({ email, received });
        }

        runs.sort((a, b) => a.received - b.received);
        if (runs.length) {
            await sendInBatches(runs.map(({ email }) => ({
                // The id stops a second run if recording the message below fails and a later check finds it again.
                id: `gmail-${nodeId}-${email.id}`,
                name: "workflow/execute",
                data: {
                    workflowId: node.workflowId,
                    triggerNodeId: nodeId,
                    // Shown in the Inngest run input, to tell where a run came from.
                    source: { trigger: "Gmail", workflow: node.workflow.name, from: email.fromEmail, subject: email.subject },
                    initialData: { [config.variableName]: email },
                },
            })));
        }

        const newCheckpoint = backlog ? checkpoint : listedAt;
        const keepFrom = Math.max(since, newCheckpoint - OVERLAP) - 5 * MINUTE;
        const remembered = new Map<string, SeenMessage>();
        for (const entry of [...seen, ...examined]) if (entry.at >= keepFrom) remembered.set(entry.id, entry);
        const nextSeen: SeenMessage[] = [...remembered.values()].slice(-MAX_SEEN);
        const newest = runs.at(-1);

        // Held back by the hourly limit rather than by this check's own: look again later, not every minute.
        const limited = room < MAX_RUNS_PER_CHECK;
        const scheduled = await schedule(backlog ? now + (limited ? 5 * MINUTE : BACKLOG_DELAY) : now + interval, {
            checkpoint: BigInt(newCheckpoint),
            seen: nextSeen,
            failures: 0,
            lastCheckedAt: new Date(now),
            lastError: room === 0 && fresh.length
                ? `Paused: ${startedLastHour} runs started in the last hour. The emails wait until it is below ${MAX_RUNS_PER_HOUR} again.`
                : more
                    ? `More than ${LIST_PAGES * 100} emails matched since the last check, so some of the oldest were missed.`
                    : null,
            ...(newest ? { lastEmail: { subject: newest.email.subject, from: newest.email.fromEmail, at: newest.received } } : {}),
        });
        return { started: runs.length, skipped: examined.length - runs.length, waiting: backlog, ...scheduled };
    } catch (error) {
        const message = error instanceof Error && error.message ? error.message : "Could not read Gmail.";
        const failures = state.failures + 1;
        // From the second failure in a row, wait longer each time: 2, 4, 8... intervals, up to six hours.
        const wait = failures > 1 ? interval * 2 ** Math.min(failures - 1, 6) : interval;
        return { failed: message, ...await schedule(now + wait, { failures, lastCheckedAt: new Date(now), lastError: message }) };
    }
}

export const checkGmailTriggers = inngest.createFunction(
    {
        id: "check-gmail-trigger",
        name: "Gmail trigger: check for new email",
        triggers: { event: "gmail/check.due" },
        // One check per trigger at a time; different triggers check in parallel.
        concurrency: { key: "event.data.nodeId", limit: 1 },
        retries: 3,
    },
    async ({ event, step }) => {
        const nodeId = typeof event.data?.nodeId === "string" ? event.data.nodeId : "";
        const slot = Number(event.data?.slot);
        if (!nodeId || !Number.isSafeInteger(slot) || slot <= 0) throw new NonRetriableError("nodeId and slot are required");
        return step.run("check-mail", () => checkGmailTrigger(nodeId, slot));
    },
);
