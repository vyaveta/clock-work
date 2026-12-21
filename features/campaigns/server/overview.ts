import "server-only";
import prisma from "@/lib/db";
import { CredentialType, NodeType } from "@/lib/generated/prisma/enums";
import { getOutreachCollection, type OutreachDraft } from "@/lib/outreach";
import { getCampaignJobs } from "@/features/executions/components/job-scraper/store";
import { listingLink, MANUAL_LABEL, MANUAL_SOURCE } from "../manual-job";
import { addressesOf, groupByJob } from "../recipients";
import { currentReason } from "../send-limits";
import type { CampaignJob, ContactStatus, JobStage } from "../types";
import { getCampaignProfile } from "./profile";

const JOB_LIMIT = 1000;

/** One stage per job; the most advanced contact wins so the list reads like a pipeline. */
function stageOf(contacts: { status: ContactStatus }[], emailCheckStatus?: string, legacySent?: boolean): JobStage {
    const has = (status: ContactStatus) => contacts.some((contact) => contact.status === status);
    if (legacySent || has("sent")) return "sent";
    if (has("queued") || has("sending")) return "working";
    if (has("failed")) return "failed";
    if (has("drafted")) return "drafted";
    if (contacts.length) return "ready";
    return emailCheckStatus ? "no_contact" : "new";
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
                .project<Pick<OutreachDraft, "_id" | "jobId" | "contactEmail" | "status" | "error" | "updatedAt">>({ jobId: 1, contactEmail: 1, status: 1, error: 1, updatedAt: 1 })
                .toArray()
            : [],
        // All of them, also the drafts of jobs that were deleted: those stay on the Review drafts page.
        outreach
            .find({ userId, status: "drafted" })
            .project<Pick<OutreachDraft, "_id" | "jobId">>({ jobId: 1 })
            .toArray(),
    ]);
    // Drafts written before a job had one draft (one per address) show as one card there, so they count as one.
    const draftsWaiting = groupByJob(waiting).length;
    // The address a draft goes to is the one it shows against. Of two drafts for one address, the later one counts.
    const draftFor = new Map(
        [...drafts]
            .sort((a, b) => new Date(a.updatedAt ?? 0).getTime() - new Date(b.updatedAt ?? 0).getTime())
            .map((draft) => [`${draft.jobId}:${String(draft.contactEmail ?? "").trim().toLowerCase()}`, draft]),
    );

    const campaignJobs: CampaignJob[] = jobs.map((job) => {
        const id = String(job._id);
        const contacts = addressesOf(job.hrEmails).map((email) => {
            const draft = draftFor.get(`${id}:${email}`);
            return { email, status: (draft?.status ?? "new") as ContactStatus, error: currentReason(draft?.error) || undefined };
        });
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
            stage: stageOf(contacts, job.emailCheckStatus, job.emailSent),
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
