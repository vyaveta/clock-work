import "server-only";

import { createHash } from "node:crypto";
import { buildSearch, parseSenders, type GmailTriggerData } from "./config";

export const MINUTE = 60_000;

/** What a trigger remembers about mail it has dealt with, stored in gmail_trigger_state.seen. */
export type SeenMessage = { id: string; at: number };

/** A short stable id for what a trigger watches. A change in it starts watching afresh. */
export const watchKey = (config: GmailTriggerData) =>
    createHash("sha256").update(JSON.stringify([buildSearch(config), parseSenders(config.mailFrom).valid])).digest("hex").slice(0, 16);

/**
 * The event for a trigger's check at `slot` (ms). Inngest delivers it at that time, and its id
 * makes a resend of the same check a no-op.
 */
export const checkEvent = (nodeId: string, slot: number) => ({
    name: "gmail/check.due",
    id: `gmail-check-${nodeId}-${slot}`,
    ts: slot,
    data: { nodeId, slot },
});
