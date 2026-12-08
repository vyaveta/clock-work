import { NonRetriableError } from "inngest";
import type { NodeExecutor } from "@/features/executions/types";
import { withNodeStatus } from "@/features/executions/lib/node-status";
import { feedErrorMessage, fetchFeed } from "@/features/rss/feed";
import { toArticle } from "@/features/rss/parse";
import { MAX_FEEDS, parseFeedUrls, toRssTriggerData } from "@/features/rss/config";

/** The newest article of the first feed that can be read: sample data for a run started by hand. */
async function newestArticle(urls: string[]) {
    const problems: string[] = [];
    for (const url of urls) {
        try {
            const result = await fetchFeed(url);
            if (result.status !== "ok") continue;
            const [newest] = [...result.feed.items].sort((a, b) =>
                (Date.parse(b.published ?? b.updated ?? "") || 0) - (Date.parse(a.published ?? a.updated ?? "") || 0));
            if (newest) return toArticle(newest);
            problems.push(`${url}: the feed has no articles yet.`);
        } catch (error) {
            problems.push(`${url}: ${feedErrorMessage(error)}`);
        }
    }
    throw new NonRetriableError(problems.length ? `No article to run with. ${problems[0]}` : "Add a feed address to the RSS Trigger.");
}

export const rssTriggerExecutor: NodeExecutor = (params) =>
    withNodeStatus(params.step, params.nodeId, "Could not read the feed", async () => {
        const { data, nodeId, context, step, report } = params;
        const config = toRssTriggerData(data);
        // A new article started this run; its details are already in the context.
        if (context[config.variableName]) return context;

        // Started by hand: use the newest article, so the steps after this one can be tried out.
        const urls = parseFeedUrls(config.feedUrls).slice(0, MAX_FEEDS);
        report?.({ input: { startedBy: "hand", usingNewestArticleFrom: urls } });
        const article = await step.run(`rss-trigger-sample-${nodeId}`, () => newestArticle(urls));
        return { ...context, [config.variableName]: article };
    });
