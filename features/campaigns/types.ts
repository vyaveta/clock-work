export type ContactStatus = "new" | "queued" | "drafted" | "sending" | "sent" | "failed";

/** Where a job is in the outreach pipeline. */
export type JobStage = "new" | "no_contact" | "ready" | "drafted" | "working" | "sent" | "failed";

export type CampaignJob = {
    id: string;
    title: string;
    company: string;
    location: string;
    url: string;
    source: string;
    postedAt?: string;
    foundAt: string;
    workflowName: string;
    contacts: { email: string; status: ContactStatus; error?: string }[];
    stage: JobStage;
};

export type CampaignCredential = { id: string; name: string; type: "GEMINI" | "GROQ" };
