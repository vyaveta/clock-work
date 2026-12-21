import "server-only";
import { ObjectId } from "mongodb";
import { getMongoDatabase } from "@/lib/mongodb";
import { addressesOf } from "../recipients";

const JOB_ID = /^[0-9a-f]{24}$/i;

/**
 * The addresses each of these jobs stores, by job id (see `addressesOf`). A job the person deleted is still read, because
 * its drafts stay on Review drafts; a job that is not theirs never is.
 */
export async function jobAddresses(userId: string, jobIds: string[]) {
    const found = new Map<string, string[]>();
    const valid = [...new Set(jobIds.filter((id) => typeof id === "string" && JOB_ID.test(id)))];
    if (!valid.length) return found;
    const jobs = await (await getMongoDatabase()).collection("matched_jobs")
        .find({ _id: { $in: valid.map((id) => new ObjectId(id)) }, userId })
        .project<{ _id: ObjectId; hrEmails?: unknown }>({ hrEmails: 1 })
        .toArray();
    for (const job of jobs) found.set(String(job._id), addressesOf(job.hrEmails));
    return found;
}
