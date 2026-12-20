import "server-only";
import { getOutreachCollection } from "@/lib/outreach";
import { buildQueue, type QueueDoc, type QueueSnapshot } from "../queue";

/**
 * How far back queueings are looked for. Far more than a finished one is shown for (see QUEUE_FRESH_MS), so one
 * that waits for its turns to go out is still found. A draft stuck for longer than this is not shown forever.
 */
const LOOK_BACK_MS = 12 * 60 * 60_000;
/** Most drafts read for the panel; a queueing is at most as long as the job list, which holds 1,000 jobs. */
const MAX_DOCS = 5000;

/** The emails the person queued with Write drafts or Write & send, and how far each has got. */
export async function getEmailQueue(userId: string, now = Date.now()): Promise<QueueSnapshot> {
    const drafts = await getOutreachCollection();
    const docs = await drafts
        .find({ userId, batchId: { $exists: true }, queuedAt: { $gte: new Date(now - LOOK_BACK_MS) } })
        // The text of the emails is not needed here, and is the bulk of a draft.
        .project<QueueDoc>({ jobId: 1, contactEmail: 1, jobTitle: 1, company: 1, jobUrl: 1, status: 1, phase: 1, error: 1, batchId: 1, task: 1, queuedAt: 1, queueOrder: 1, updatedAt: 1, sendAt: 1 })
        .limit(MAX_DOCS)
        .toArray();
    return buildQueue(docs, now);
}
