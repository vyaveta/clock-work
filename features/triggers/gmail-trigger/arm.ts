import "server-only";

import { inngest } from "@/inngest/client";
import prisma from "@/lib/db";
import { NodeType } from "@/lib/generated/prisma/enums";
import { gmailTriggerProblem, isGmailConfigured, toGmailTriggerData } from "./config";
import { MINUTE, checkEvent, watchKey } from "./state";

/** A check this late means the chain stopped (for example Inngest was unreachable). */
const LATE = 15 * MINUTE;

/**
 * Called after a workflow is saved. Starts watching for a Gmail trigger that is new, whose filters
 * changed (only mail from this moment on counts), that has a shorter interval than its next check
 * allows, or whose chain of checks stopped. Otherwise the running chain goes on.
 */
export async function armGmailTriggers(nodes: { id: string; type?: string | null; data?: Record<string, unknown> }[]) {
    await Promise.all(nodes.filter((node) => node.type === NodeType.GMAIL_TRIGGER).map(async (node) => {
        try {
            // Not set up yet, or filters that cannot work (the dialog reports those): nothing to watch.
            if (!isGmailConfigured(node.data)) return;
            const config = toGmailTriggerData(node.data);
            if (gmailTriggerProblem(config)) return;

            const now = Date.now();
            const interval = config.interval * MINUTE;
            const key = watchKey(config);
            const state = await prisma.gmailTriggerState.findUnique({ where: { nodeId: node.id }, select: { slot: true, query: true } });
            const slot = Number(state?.slot ?? 0);
            const changed = state?.query !== key;
            const start = !state || changed || slot < now - interval - LATE || slot > now + interval + MINUTE;
            if (!start) return;

            await prisma.gmailTriggerState.upsert({
                where: { nodeId: node.id },
                create: { nodeId: node.id, slot: BigInt(now), query: key, since: BigInt(now), checkpoint: BigInt(now) },
                update: {
                    slot: BigInt(now),
                    // New filters watch from now on: older mail never starts a run.
                    ...(changed ? { query: key, since: BigInt(now), checkpoint: BigInt(now), seen: [], failures: 0, lastError: null } : {}),
                },
            });
            try {
                await inngest.send(checkEvent(node.id, now));
            } catch (error) {
                console.error("Could not start the Gmail trigger", { nodeId: node.id, error: error instanceof Error ? error.message : error });
                // Marks the chain as stopped, so the next save tries again.
                await prisma.gmailTriggerState.updateMany({ where: { nodeId: node.id, slot: BigInt(now) }, data: { slot: BigInt(0) } });
            }
        } catch (error) {
            console.error("Could not set up the Gmail trigger", { nodeId: node.id, error: error instanceof Error ? error.message : error });
        }
    }));
}
