import type { CampaignJob } from "./types";

/** A job can be ticked, to delete it or to email it, unless an email for it is being written or sent. */
export const canSelect = (job: CampaignJob) => job.stage !== "working";

/** A job can be emailed when it has an address and is neither finished nor being worked on. */
export const canContact = (job: CampaignJob) => job.contacts.length > 0 && job.stage !== "sent" && job.stage !== "working";
