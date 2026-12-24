import type { MailReply } from "./replies";

/** `bounced`: the email to this address was sent and came back. */
export type ContactStatus = "new" | "queued" | "drafted" | "sending" | "sent" | "bounced" | "failed";

/** Where a job is in the outreach pipeline. After "sent" comes what the company answered (see replies.ts). */
export type JobStage = "new" | "no_contact" | "ready" | "drafted" | "working" | "sent" | "failed" | "interview" | "replied" | "rejected" | "bounced";

/** The email that was sent for a job, and what came back. Plain values, for client components. */
export type JobMail = {
    id: string;
    to: string;
    sentAt: string;
    reply: (Omit<MailReply, "at" | "messageId" | "threadId"> & { at: string; link: string }) | null;
    /** Its follow-up: being written, waiting on Review drafts, on its way out, or sent. `failed` could not be written. */
    followUp: { state: "writing" | "ready" | "sending" | "sent" | "failed"; at: string; error: string } | null;
};

export type CampaignJob = {
    id: string;
    title: string;
    company: string;
    location: string;
    /** A web address, or empty for a job added by hand without a link. */
    url: string;
    /** The job board, or "manual" for a job the person added themselves (see manual-job.ts). */
    source: string;
    postedAt?: string;
    foundAt: string;
    workflowName: string;
    contacts: { email: string; status: ContactStatus; error?: string }[];
    stage: JobStage;
    /** Null while nothing was sent. */
    mail: JobMail | null;
};

export type CampaignCredential = { id: string; name: string; type: "GEMINI" | "GROQ" };
