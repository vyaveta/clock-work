import "server-only";
import { listOutreachDrafts, type OutreachDraft } from "@/lib/outreach";
import { choicesFor, groupByJob } from "../recipients";
import { currentReason } from "../send-limits";
import { jobAddresses } from "./recipients";
import { getContactedAddresses } from "./send-guard";

/** One card on Review drafts: a job's email, with the addresses it can go to. Plain values, for a client component. */
export type ReviewDraft = {
    id: string;
    jobTitle: string;
    company: string;
    /** The address it goes to now. */
    contactEmail: string;
    /** Every address it can go to, best first. More than one means the person picks. */
    choices: string[];
    /** Those of them that were already emailed (they can still be picked: sending is where the rules apply). */
    emailed: string[];
    jobUrl: string;
    provider: string;
    model: string;
    subject: string;
    body: string;
    status: string;
    /** Why the last try to send it was held back. */
    error: string;
    attachment: NonNullable<OutreachDraft["attachment"]>;
};

/**
 * The drafts waiting for review, one per job. Drafts written before a job had one draft (one per address) come as one
 * card, the latest of them, with every address among its choices.
 */
export async function getReviewDrafts(userId: string): Promise<ReviewDraft[]> {
    const groups = groupByJob((await listOutreachDrafts(userId)).filter((draft) => draft.status === "drafted"));
    const [listed, contacted] = await Promise.all([
        jobAddresses(userId, groups.map(({ draft }) => draft.jobId)).catch((error) => {
            // Without the job's addresses a card offers the ones its drafts have, and the page still opens.
            console.error("Could not read the addresses of the jobs", error instanceof Error ? error.name : "Error");
            return new Map<string, string[]>();
        }),
        getContactedAddresses(userId),
    ]);
    return groups.map(({ draft, extras }) => {
        const choices = choicesFor(listed.get(draft.jobId) ?? [], draft.contactEmail, extras.map((extra) => extra.contactEmail));
        return {
            id: draft._id,
            jobTitle: draft.jobTitle,
            company: draft.company,
            contactEmail: draft.contactEmail.trim().toLowerCase(),
            choices,
            emailed: choices.filter((email) => contacted.has(email)),
            jobUrl: draft.jobUrl,
            provider: draft.provider,
            model: draft.model,
            subject: draft.subject ?? "",
            body: draft.body ?? "",
            status: draft.status,
            // A draft held back while the app still had a daily limit keeps those words in the database; they are not shown.
            error: currentReason(draft.error),
            attachment: draft.attachment ?? { type: "resume" as const },
        };
    });
}
