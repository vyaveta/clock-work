import "server-only";
import prisma from "@/lib/db";
import { CredentialType, NodeType } from "@/lib/generated/prisma/enums";
import { getOutreachCollection, outreachId, type OutreachDraft } from "@/lib/outreach";
import { getCampaignJobs } from "@/features/executions/components/job-scraper/store";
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

export async function getCampaignOverview(userId: string) {
    const workflows = await prisma.workFlow.findMany({
        where: { userId, nodes: { some: { type: { in: [NodeType.JOB_SCRAPER, NodeType.HR_EMAIL_FINDER] } } } },
        orderBy: { updatedAt: "desc" },
        select: { id: true, name: true },
    });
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

    // Drafts and sends live in their own collection, keyed by user, job and address.
    const drafts = jobs.length
        ? await (await getOutreachCollection())
            .find({ userId, jobId: { $in: jobs.map((job) => String(job._id)) } })
            .project<Pick<OutreachDraft, "_id" | "status" | "error">>({ status: 1, error: 1 })
            .toArray()
        : [];
    const draftById = new Map(drafts.map((draft) => [draft._id, draft]));

    const campaignJobs: CampaignJob[] = jobs.map((job) => {
        const id = String(job._id);
        const contacts = [...new Set((job.hrEmails ?? []).map((email) => email.toLowerCase()))].map((email) => {
            const draft = draftById.get(outreachId(userId, id, email));
            return { email, status: (draft?.status ?? "new") as ContactStatus, error: draft?.error || undefined };
        });
        return {
            id,
            title: job.title,
            company: job.company,
            location: job.location,
            url: job.url,
            source: job.source,
            postedAt: job.postedAt,
            foundAt: job.lastSeenAt.toISOString(),
            workflowName: workflowNames[job.workflowId] ?? "Job search",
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
        draftsWaiting: drafts.filter((draft) => draft.status === "drafted").length,
    };
}
