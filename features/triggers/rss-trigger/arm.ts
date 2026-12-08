import "server-only";

import { inngest } from "@/inngest/client";
import prisma from "@/lib/db";
import { NodeType } from "@/lib/generated/prisma/enums";
import { MAX_FEEDS, parseFeedUrls, toRssTriggerData } from "@/features/rss/config";
import { MINUTE, checkEvent, feedKey, type FeedStates } from "./state";

/** A check this late means the chain stopped (for example Inngest was unreachable). */
const LATE = 15 * MINUTE;

/**
 * Called after a workflow is saved. Starts a check now for an RSS trigger that is new, has a
 * new feed (so its existing articles are recorded straight away), has a shorter interval than
 * its next check allows, or whose chain of checks stopped. Otherwise the running chain goes on.
 */
export async function armRssTriggers(nodes: { id: string; type?: string | null; data?: Record<string, unknown> }[]) {
    await Promise.all(nodes.filter((node) => node.type === NodeType.RSS_TRIGGER).map(async (node) => {
        try {
            const config = toRssTriggerData(node.data);
            const urls = parseFeedUrls(config.feedUrls).slice(0, MAX_FEEDS);
            // Without feeds there is nothing to check; a running chain stops at its next check.
            if (!urls.length) return;

            const now = Date.now();
            const interval = config.interval * MINUTE;
            const state = await prisma.rssTriggerState.findUnique({ where: { nodeId: node.id }, select: { slot: true, feeds: true } });
            const known = (state?.feeds ?? {}) as FeedStates;
            const slot = Number(state?.slot ?? 0);
            const start = !state
                || urls.some((url) => known[feedKey(url)]?.url !== url)
                || slot < now - interval - LATE
                || slot > now + interval + MINUTE;
            if (!start) return;

            await prisma.rssTriggerState.upsert({
                where: { nodeId: node.id },
                create: { nodeId: node.id, slot: BigInt(now) },
                update: { slot: BigInt(now) },
            });
            try {
                await inngest.send(checkEvent(node.id, now));
            } catch (error) {
                console.error("Could not start the RSS trigger", { nodeId: node.id, error: error instanceof Error ? error.message : error });
                // Marks the chain as stopped, so the next save tries again.
                await prisma.rssTriggerState.updateMany({ where: { nodeId: node.id, slot: BigInt(now) }, data: { slot: BigInt(0) } });
            }
        } catch (error) {
            console.error("Could not set up the RSS trigger", { nodeId: node.id, error: error instanceof Error ? error.message : error });
        }
    }));
}
