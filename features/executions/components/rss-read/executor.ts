import { NonRetriableError } from "inngest";
import type { NodeExecutor, NodeExecutorParams } from "@/features/executions/types";
import { withNodeStatus } from "@/features/executions/lib/node-status";
import { fill } from "@/features/meta/server/template";
import { feedErrorMessage, fetchFeed, isTransientFeedError } from "@/features/rss/feed";
import { CONTENT_MAX, toArticle, trimArticle, type ParsedItem } from "@/features/rss/parse";
import { MAX_FEEDS, RSS_MAX_AGES, parseFeedUrls, toRssReadData, type FeedArticle, type FeedInfo, type RssReadData } from "@/features/rss/config";
import { checkPublicUrl } from "@/lib/safe-fetch";

type Params = NodeExecutorParams<Partial<RssReadData>>;

/** The whole result stays well under Inngest's step output limit, however many articles are kept. */
const TEXT_BUDGET = 400_000;

export const rssReadExecutor: NodeExecutor<Partial<RssReadData>> = (params) =>
    withNodeStatus(params.step, params.nodeId, "Could not read the feed", () => readFeeds(params));

async function readFeeds({ data, nodeId, context, step, report }: Params) {
    const config = toRssReadData(data);
    const urls = parseFeedUrls(fill(config.feedUrls, context));
    if (!urls.length) throw new NonRetriableError("Add a feed address to the RSS Read node.");
    if (urls.length > MAX_FEEDS) throw new NonRetriableError(`RSS Read reads up to ${MAX_FEEDS} feeds at a time; it was given ${urls.length}.`);
    for (const url of urls) {
        try {
            checkPublicUrl(url);
        } catch (error) {
            throw new NonRetriableError(feedErrorMessage(error));
        }
    }
    report?.({ input: { feeds: urls, maxItems: config.maxItems, published: RSS_MAX_AGES.find((age) => age.value === config.maxAge)?.label } });

    const result = await step.run(`rss-read-${nodeId}`, () => readAll(urls, config));
    return { ...context, [config.variableName]: result };
}

const dateOf = (article: FeedArticle) => {
    const time = Date.parse(article.published ?? article.updated ?? "");
    return Number.isNaN(time) ? null : time;
};

async function readAll(urls: string[], config: RssReadData) {
    const reads = await Promise.all(urls.map(async (url) => {
        try {
            const result = await fetchFeed(url);
            if (result.status !== "ok") throw new Error("The feed sent no articles.");
            return { url, result };
        } catch (error) {
            return { url, error };
        }
    }));

    const errors = reads.flatMap((read) => ("error" in read ? [{ url: read.url, error: feedErrorMessage(read.error) }] : []));
    if (errors.length === reads.length) {
        const message = urls.length === 1 ? errors[0].error : `None of the ${urls.length} feeds could be read. ${errors[0].url}: ${errors[0].error}`;
        // Timeouts and server errors are worth another try; a missing feed or a blocked address is not.
        if (reads.some((read) => "error" in read && isTransientFeedError(read.error))) throw new Error(message);
        throw new NonRetriableError(message);
    }

    const feeds: (FeedInfo & { count: number })[] = [];
    const items: ParsedItem[] = [];
    const seen = new Set<string>();
    for (const read of reads) {
        if (!("result" in read) || !read.result) continue;
        const { url, feed } = read.result;
        feeds.push({ ...feed.info, url, count: feed.items.length });
        for (const item of feed.items) {
            // The same article in two feeds is listed once.
            if (item.keys.some((key) => seen.has(key))) continue;
            item.keys.forEach((key) => seen.add(key));
            items.push(item);
        }
    }

    const maxAge = RSS_MAX_AGES.find((age) => age.value === config.maxAge)?.ms ?? 0;
    const since = maxAge ? Date.now() - maxAge : null;
    const kept = items
        // With a date filter, articles without a date are left out: their age is unknown.
        .filter((item) => since === null || (dateOf(item) ?? 0) >= since)
        .map((item, index) => ({ item, index, time: dateOf(item) }))
        // Newest first; undated articles keep feed order, after the dated ones.
        .sort((a, b) => {
            if (a.time !== null && b.time !== null) return b.time - a.time;
            if (a.time === null && b.time === null) return a.index - b.index;
            return a.time === null ? 1 : -1;
        })
        .slice(0, config.maxItems);

    const perArticle = Math.min(CONTENT_MAX, Math.max(2_000, Math.floor(TEXT_BUDGET / Math.max(kept.length, 1))));
    const articles = kept.map(({ item }) => trimArticle(toArticle(item), perArticle));

    return {
        items: articles,
        count: articles.length,
        latest: articles[0] ?? null,
        /** The first feed that could be read; `feeds` lists all of them. */
        feed: feeds[0],
        feeds,
        errors,
    };
}
