import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { getMongoDatabase } from "@/lib/mongodb";
import { MANUAL_LABEL, MANUAL_LIMITS, MANUAL_SOURCE, MANUAL_WORKFLOW_ID, NO_TITLE, type ManualJob } from "../manual-job";

/** Something the person can fix: the message is written for them. */
export class ManualJobError extends Error {
    constructor(message: string, readonly status = 400) {
        super(message);
    }
}

const jobs = async () => (await getMongoDatabase()).collection("matched_jobs");

/**
 * What makes two entries the same job, so that sending the form twice (a double click, a retry) adds one job. A job
 * that was deleted is not counted: adding it again makes a new one.
 */
export const fingerprintOf = (job: ManualJob) => createHash("sha256")
    .update(JSON.stringify([job.company.toLowerCase(), job.title.toLowerCase(), job.link, [...job.emails].sort(), job.location.toLowerCase(), job.notes, job.description]))
    .digest("hex");

/**
 * Saves a job the person added by hand, in the same collection as the jobs their workflows find, so the campaign's
 * drafting, sending and deleting need nothing of their own for it. Returns its id, and whether it was new.
 *
 * `url` is never the person's link: the collection keeps one job per (user, url), and a link they typed twice, or one a
 * workflow finds later, must not be merged with their entry. Their link is stored as `link`.
 */
export async function addManualJob(userId: string, job: ManualJob, now = Date.now()) {
    const collection = await jobs();
    const fingerprint = fingerprintOf(job);
    const mine = { userId, workflowId: MANUAL_WORKFLOW_ID, deletedAt: null };

    const same = await collection.findOne({ ...mine, fingerprint }, { projection: { _id: 1 } });
    if (same) return { id: String(same._id), created: false };

    if (await collection.countDocuments(mine) >= MANUAL_LIMITS.jobs) {
        throw new ManualJobError(`You already have ${MANUAL_LIMITS.jobs} jobs added by hand. Delete some before adding more.`, 409);
    }

    const at = new Date(now);
    const { insertedId } = await collection.insertOne({
        userId,
        workflowId: MANUAL_WORKFLOW_ID,
        source: MANUAL_SOURCE,
        title: job.title || NO_TITLE,
        company: job.company,
        location: job.location,
        url: `manual:${randomUUID()}`,
        link: job.link,
        description: job.description,
        notes: job.notes,
        searchTitle: MANUAL_LABEL,
        searchLocation: job.location,
        freshness: "all",
        hrEmails: job.emails,
        generalEmails: [],
        // Found by the person, so no address search is ever needed for it.
        emailCheckStatus: "found",
        emailCheckedAt: at,
        emailSent: false,
        fingerprint,
        firstSeenAt: at,
        lastSeenAt: at,
        seenCount: 1,
        createdAt: at,
        updatedAt: at,
    });
    return { id: String(insertedId), created: true };
}
