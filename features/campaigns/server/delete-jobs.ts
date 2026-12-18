import "server-only";
import { ObjectId } from "mongodb";
import { getMongoDatabase } from "@/lib/mongodb";
import { getOutreachCollection } from "@/lib/outreach";
import { cleanupCutoff } from "../job-cleanup";

/**
 * Deleting a job hides it from the campaign list and keeps it. It stays in the database with a `deletedAt`
 * time, so a workflow that finds the same listing again doesn't bring it back, the campaign's "already
 * emailed" checks and the workflow Gmail node's limits still know the address, and an Undo can restore it.
 */

export type JobSelection =
    | { by: "ids"; ids: string[] }
    /** Jobs last found more than `days` days ago, among the workflows the campaign reads. */
    | { by: "age"; days: number; keepEmailed: boolean; workflowIds: string[] };

const jobs = async () => (await getMongoDatabase()).collection("matched_jobs");

/** Lists of ids can be long: ask the database for them a thousand at a time. */
function* chunks<T>(list: T[], size = 1000) {
    for (let index = 0; index < list.length; index += size) yield list.slice(index, index + size);
}

/**
 * The jobs the selection names that can be deleted now. A job is left out when an email for it is being written or
 * sent (its place in the queue would be lost), and, for "older than", when it was already emailed and the person
 * asked to keep those. `busy` counts the first kind so the page can say so.
 */
export async function pickJobs(userId: string, selection: JobSelection, now = Date.now()) {
    const filter = selection.by === "ids"
        ? { _id: { $in: selection.ids.map((id) => new ObjectId(id)) }, userId, deletedAt: null }
        : { userId, workflowId: { $in: selection.workflowIds }, deletedAt: null, lastSeenAt: { $lt: cleanupCutoff(selection.days, now) } };
    const found = await (await jobs()).find(filter).project<{ _id: ObjectId; emailSent?: boolean }>({ emailSent: 1 }).toArray();

    const drafts = await getOutreachCollection();
    const busy = new Set<string>();
    const sent = new Set<string>();
    for (const part of chunks(found.map((job) => String(job._id)))) {
        const rows = await drafts
            .find({ userId, jobId: { $in: part }, status: { $in: ["queued", "sending", "sent"] } })
            .project<{ jobId: string; status: string }>({ jobId: 1, status: 1 })
            .toArray();
        for (const row of rows) (row.status === "sent" ? sent : busy).add(row.jobId);
    }

    const keepEmailed = selection.by === "age" && selection.keepEmailed;
    const ids = found
        .filter((job) => !busy.has(String(job._id)) && !(keepEmailed && (job.emailSent || sent.has(String(job._id)))))
        .map((job) => job._id);
    return { ids, busy: found.filter((job) => busy.has(String(job._id))).length };
}

/**
 * Hides the jobs. `stamp` is the time they were deleted, and the same for the whole request: it is what
 * `restoreJobs` takes to bring that request's jobs back.
 */
export async function deleteJobs(userId: string, selection: JobSelection, now = Date.now()) {
    const { ids, busy } = await pickJobs(userId, selection, now);
    if (!ids.length) return { deleted: 0, busy, stamp: null };
    const stamp = new Date(now);
    const collection = await jobs();
    let deleted = 0;
    for (const part of chunks(ids)) {
        // Only jobs that are still there, so a second tab deleting the same jobs doesn't count them twice.
        const result = await collection.updateMany({ _id: { $in: part }, userId, deletedAt: null }, { $set: { deletedAt: stamp } });
        deleted += result.modifiedCount;
    }
    return { deleted, busy, stamp: stamp.toISOString() };
}

/** Brings back the jobs one request deleted. Only the person's own, and only those deleted at exactly `stamp`. */
export async function restoreJobs(userId: string, stamp: Date) {
    const result = await (await jobs()).updateMany({ userId, deletedAt: stamp }, { $unset: { deletedAt: "" } });
    return result.modifiedCount;
}
