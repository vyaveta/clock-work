import type { CampaignJob, JobStage } from "./types";

/** A job can be ticked, to delete it or to email it, unless an email for it is being written or sent. */
export const canSelect = (job: CampaignJob) => job.stage !== "working";

const FINISHED: JobStage[] = ["sent", "interview", "replied", "rejected"];

/** The addresses a job can still be written to: all but those an email came back from. */
export const openContacts = (job: Pick<CampaignJob, "contacts">) => job.contacts.filter((contact) => contact.status !== "bounced");

/** A job can be emailed when it has an address left to try and is neither finished nor being worked on. */
export const canContact = (job: CampaignJob) => openContacts(job).length > 0 && job.stage !== "working" && !FINISHED.includes(job.stage);
