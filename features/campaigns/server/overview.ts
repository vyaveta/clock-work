import "server-only";
import prisma from "@/lib/db";
import { CredentialType, NodeType } from "@/lib/generated/prisma/enums";
import { getOutreachCollection, type OutreachDraft } from "@/lib/outreach";
import { getCampaignJobs } from "@/features/executions/components/job-scraper/store";
import { listingLink, MANUAL_LABEL, MANUAL_SOURCE } from "../manual-job";
import { addressesOf, groupByJob } from "../recipients";
import { jobOutcome } from "../replies";
import { currentReason } from "../send-limits";
import type { CampaignJob, ContactStatus, JobMail, JobStage } from "../types";
import { MAIL_FIELDS, toJobMail, type MailRow } from "./job-mail";
import { getCampaignProfile } from "./profile";

const JOB_LIMIT = 1000;

/** One stage per job; the most advanced contact wins so the list reads like a pipeline. An answer comes after everything else. */
function stageOf(contacts: { status: ContactStatus }[], outcome: ReturnType<typeof jobOutcome>, emailCheckStatus?: string, markedSent?: boolean): JobStage {
    const has = (status: ContactStatus) => contacts.some((contact) => contact.status === status);
    if (outcome && outcome !== "bounced") return outcome;
    // A job is marked as emailed when its email goes out, and stays so when that email comes back.
    if (has("sent") || (markedSent && outcome !== "bounced")) return "sent";
    if (has("queued") || has("sending")) return "working";
    if (has("failed")) return "failed";
    if (has("drafted")) return "drafted";
    if (outcome === "bounced") return "bounced";
    if (contacts.length) return "ready";
    return emailCheckStatus ? "no_contact" : "new";
}

/** The email to show for a job that was emailed: the one that decided its outcome, or the last that arrived. */
function mailOf(sent: MailRow[], outcome: ReturnType<typeof jobOutcome>, followUps: Map<string, MailRow>): JobMail | null {
    const newest = [...sent].sort((a, b) => new Date(b.sentAt ?? b.updatedAt).getTime() - new Date(a.sentAt ?? a.updatedAt).getTime());
    const mail = newest.find((draft) => outcome && draft.reply?.outcome === outcome) ?? newest.find((draft) => draft.reply?.outcome !== "bounced") ?? newest[0];
    return mail ? toJobMail(mail, followUps.get(mail._id)) : null;
}

/** The workflows the campaign reads its jobs from: those with a Job Search or Find HR Emails node. */
export const campaignWorkflows = (userId: string) => prisma.workFlow.findMany({
    where: { userId, nodes: { some: { type: { in: [NodeType.JOB_SCRAPER, NodeType.HR_EMAIL_FINDER] } } } },
    orderBy: { updatedAt: "desc" },
    select: { id: true, name: true },
});

export async function getCampaignOverview(userId: string) {
    const workflows = await campaignWorkflows(userId);
    const workflowNames = Object.fromEntries(workflows.map((workflow) => [workflow.id, workflow.name]));

    const [{ jobs, truncated }, resume, credentials, profile] = await Promise.all([
        getCampaignJobs(userId, workflows.map((workflow) => workflow.id), JOB_LIMIT),
        prisma.resumeAsset.findUnique({ where: { userId }, select: { fileName: true, sizeBytes: true, updatedAt: true } }),
        prisma.credential.findMany({
            where: { userId, type: { in: [CredentialType.GEMINI, CredentialType.GROQ] } },
            orderBy: { updatedAt: "desc" },
            select: { id: true, name: true, type: true },
        }),
        getCampaignProfile(userId),
    ]);

    // Drafts and sends live in their own collection, keyed by user and job. A job has one draft, for the address it goes to.
    const outreach = await getOutreachCollection();
    const [drafts, waiting] = await Promise.all([
        jobs.length
            ? outreach
                .find({ userId, jobId: { $in: jobs.map((job) => String(job._id)) } })
                .project<MailRow>(MAIL_FIELDS)
                .toArray()
            : [],
        // All of them, also the drafts of jobs that were deleted: those stay on the Review drafts page.
        outreach
            .find({ userId, status: "drafted" })
            .project<Pick<OutreachDraft, "_id" | "jobId" | "kind">>({ jobId: 1, kind: 1 })
            .toArray(),
    ]);
    // Drafts written before a job had one draft (one per address) show as one card there, so they count as one.
    const draftsWaiting = groupByJob(waiting).length;
    // A follow-up belongs to the email it goes after, not to the list of addresses.
    const followUps = new Map(drafts.filter((draft) => draft.kind === "follow_up").map((draft) => [draft.followsUp ?? "", draft]));
    const firsts = drafts.filter((draft) => draft.kind !== "follow_up");
    const sentFor = new Map<string, MailRow[]>();
    for (const draft of firsts) if (draft.status === "sent") sentFor.set(draft.jobId, [...(sentFor.get(draft.jobId) ?? []), draft]);
    // The address a draft goes to is the one it shows against. Of two drafts for one address, the later one counts.
    const draftFor = new Map(
        [...firsts]
            .sort((a, b) => new Date(a.updatedAt ?? 0).getTime() - new Date(b.updatedAt ?? 0).getTime())
            .map((draft) => [`${draft.jobId}:${String(draft.contactEmail ?? "").trim().toLowerCase()}`, draft]),
    );

    const campaignJobs: CampaignJob[] = jobs.map((job) => {
        const id = String(job._id);
        const contacts = addressesOf(job.hrEmails).map((email) => {
            const draft = draftFor.get(`${id}:${email}`);
            if (draft?.status === "sent" && draft.reply?.outcome === "bounced") return { email, status: "bounced" as const, error: draft.reply.excerpt };
            return { email, status: (draft?.status ?? "new") as ContactStatus, error: currentReason(draft?.error) || undefined };
        });
        const sent = sentFor.get(id) ?? [];
        const outcome = jobOutcome(sent.map((draft) => draft.reply?.outcome));
        return {
            id,
            title: job.title,
            company: job.company,
            location: job.location,
            // Only a plain web address is ever made into a link; a job added by hand without one has none.
            url: listingLink(job),
            source: job.source,
            postedAt: job.postedAt,
            foundAt: job.lastSeenAt.toISOString(),
            workflowName: job.source === MANUAL_SOURCE ? MANUAL_LABEL : workflowNames[job.workflowId] ?? "Job search",
            contacts,
            stage: stageOf(contacts, outcome, job.emailCheckStatus, job.emailSent),
            mail: mailOf(sent, outcome, followUps),
        };
    });

    return {
        jobs: campaignJobs,
        truncated,
        workflows,
        resume: resume && { fileName: resume.fileName, sizeBytes: resume.sizeBytes, updatedAt: resume.updatedAt.toISOString() },
        credentials,
        profile,
        draftsWaiting,
    };
}
