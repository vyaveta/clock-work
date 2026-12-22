import mongoose, { Schema, type Model } from "mongoose";
import { connectMongoose } from "@/lib/mongoose";
import { MANUAL_SOURCE, MANUAL_WORKFLOW_ID } from "@/features/campaigns/manual-job";
import type { JobFreshness, JobSource } from "./types";
import type { JobListing } from "./listing";

export type MatchedJobDocument = Omit<JobListing, "source"> & {
  /** A job board, or "manual" for a job the person added themselves (written by server/manual-jobs.ts). */
  source: JobSource | typeof MANUAL_SOURCE;
  /** For a job added by hand: the link the person gave (`url` is then only a unique key), what they asked of the email. */
  link?: string;
  notes?: string;
  userId: string;
  workflowId: string;
  searchTitle: string;
  searchLocation: string;
  freshness: JobFreshness;
  companyWebsite?: string;
  hrEmails: string[];
  generalEmails?: string[];
  emailCheckedAt?: Date;
  emailCheckStatus?: "found" | "not_found" | "website_not_found" | "error";
  emailCheckError?: string;
  emailSent: boolean;
  emailSentAt?: Date;
  firstSeenAt: Date;
  lastSeenAt: Date;
  seenCount: number;
  /**
   * When the user deleted the job from the campaign list. A deleted job is hidden, not erased: it stays here,
   * so a workflow that finds it again leaves it deleted, and the "already emailed" checks still know it.
   */
  deletedAt?: Date;
};

/** A job added by hand may have no location: only the ones a job board found must. */
function requiredUnlessManual(this: { source?: string }): boolean {
  return this.source !== MANUAL_SOURCE;
}

const matchedJobSchema = new Schema<MatchedJobDocument>({
  userId: { type: String, required: true },
  workflowId: { type: String, required: true },
  searchTitle: { type: String, required: true },
  searchLocation: { type: String, required: requiredUnlessManual },
  freshness: { type: String, enum: ["2days", "week", "all"], required: true },
  title: { type: String, required: true },
  description: { type: String },
  company: { type: String, required: true },
  location: { type: String, required: requiredUnlessManual },
  url: { type: String, required: true },
  source: { type: String, enum: ["linkedin", "internshala", "shine", "remotive", "remoteok", "jobicy", "indeed", "naukri", MANUAL_SOURCE], required: true },
  link: { type: String },
  notes: { type: String },
  companyWebsite: { type: String },
  postedAt: { type: String },
  hrEmails: { type: [String], default: [] },
  generalEmails: { type: [String], default: [] },
  emailCheckedAt: { type: Date },
  emailCheckStatus: { type: String, enum: ["found", "not_found", "website_not_found", "error"] },
  emailCheckError: { type: String },
  emailSent: { type: Boolean, default: false },
  emailSentAt: { type: Date },
  firstSeenAt: { type: Date, required: true },
  lastSeenAt: { type: Date, required: true },
  seenCount: { type: Number, required: true, default: 1 },
  deletedAt: { type: Date },
}, {
  collection: "matched_jobs",
  timestamps: true,
  strict: true,
});

matchedJobSchema.index({ userId: 1, url: 1 }, { unique: true, name: "unique_user_job_url" });
matchedJobSchema.index({ userId: 1, lastSeenAt: -1 }, { name: "user_job_last_seen" });
matchedJobSchema.index({ userId: 1, emailCheckedAt: 1, lastSeenAt: -1 }, { name: "user_job_email_check" });

const MatchedJob = (mongoose.models.MatchedJob as Model<MatchedJobDocument> | undefined)
  ?? mongoose.model<MatchedJobDocument>("MatchedJob", matchedJobSchema);

export async function upsertMatchedJobs(input: {
  userId: string;
  workflowId: string;
  searchTitle: string;
  searchLocation: string;
  freshness: JobFreshness;
  jobs: JobListing[];
}) {
  if (input.jobs.length === 0) return { inserted: 0, updated: 0 };

  await connectMongoose();
  await MatchedJob.init();
  const now = new Date();
  const uniqueJobs = new Map(input.jobs.map((job) => [`${input.userId}:${job.url}`, job]));
  const operations = [...uniqueJobs.values()].map((job) => ({
    updateOne: {
      filter: { userId: input.userId, url: job.url },
      update: {
        $set: {
          ...job,
          ...(job.companyWebsite ? { companyWebsite: job.companyWebsite } : {}),
          ...(job.hrEmails?.length ? { hrEmails: job.hrEmails } : {}),
          workflowId: input.workflowId,
          searchTitle: input.searchTitle,
          searchLocation: input.searchLocation,
          freshness: input.freshness,
          lastSeenAt: now,
        },
        $setOnInsert: { firstSeenAt: now },
        $inc: { seenCount: 1 },
      },
      upsert: true,
    },
  }));

  const result = await MatchedJob.bulkWrite(operations, { ordered: false });
  return { inserted: result.upsertedCount, updated: result.modifiedCount };
}

/** The job links among `urls` that are saved with a description already. */
export async function getDescribedJobUrls(userId: string, urls: string[]) {
  if (urls.length === 0) return [];
  await connectMongoose();
  await MatchedJob.init();
  const jobs = await MatchedJob.find({ userId, url: { $in: urls }, description: { $nin: [null, ""] } })
    .select({ url: 1 })
    .lean()
    .exec();
  return jobs.map((job) => job.url);
}

export async function getMatchedJobsNeedingHrEmails(userId: string, workflowId: string, limit: number) {
  await connectMongoose();
  await MatchedJob.init();
  return MatchedJob.find({
    userId,
    workflowId,
    // A job the user deleted is not looked up again.
    deletedAt: null,
    // Empty results stay eligible so users can rerun after discovery logic improves
    // or a company publishes a recruiting address.
    $or: [{ hrEmails: { $exists: false } }, { hrEmails: { $size: 0 } }],
  }).sort({ emailCheckedAt: 1, lastSeenAt: -1 }).limit(limit).lean().exec();
}

export async function getMatchedJobsWithHrEmails(userId: string, workflowId: string, limit = 2000) {
  await connectMongoose();
  await MatchedJob.init();
  return MatchedJob.find({ userId, workflowId, deletedAt: null, hrEmails: { $exists: true, $ne: [] } })
    .sort({ lastSeenAt: -1 })
    .limit(limit)
    .select({ title: 1, company: 1, url: 1, hrEmails: 1 })
    .lean()
    .exec();
}

/**
 * Newest jobs first, for the campaign page: those the person's workflows found, and those they added by hand, which
 * belong to no workflow. Deleted jobs are left out. One extra is fetched to tell if the list was cut.
 */
export async function getCampaignJobs(userId: string, workflowIds: string[], limit: number) {
  await connectMongoose();
  await MatchedJob.init();
  const jobs = await MatchedJob.find({ userId, workflowId: { $in: [...workflowIds, MANUAL_WORKFLOW_ID] }, deletedAt: null })
    .sort({ lastSeenAt: -1 })
    .limit(limit + 1)
    .select({ title: 1, company: 1, location: 1, url: 1, link: 1, source: 1, postedAt: 1, hrEmails: 1, emailCheckStatus: 1, lastSeenAt: 1, workflowId: 1, emailSent: 1 })
    .lean()
    .exec();
  return { jobs: jobs.slice(0, limit), truncated: jobs.length > limit };
}

export async function markMatchedJobEmailSent(userId: string, jobId: string) {
  await connectMongoose();
  const result = await MatchedJob.updateOne(
    { _id: jobId, userId },
    { $set: { emailSent: true, emailSentAt: new Date() } },
  );
  if (result.matchedCount === 0) throw new Error("Matched job not found for this user");
}

export async function updateMatchedJobHrEmails(input: {
  id: string;
  companyWebsite?: string;
  hrEmails: string[];
  generalEmails?: string[];
  status: "found" | "not_found" | "website_not_found" | "error";
  error?: string;
}) {
  await connectMongoose();
  const result = await MatchedJob.updateOne(
    { _id: input.id },
    {
      $set: {
        ...(input.companyWebsite ? { companyWebsite: input.companyWebsite } : {}),
        hrEmails: input.hrEmails,
        generalEmails: input.generalEmails ?? [],
        emailCheckedAt: new Date(),
        emailCheckStatus: input.status,
        ...(input.error ? { emailCheckError: input.error } : { emailCheckError: "" }),
      },
    },
  );
  if (result.matchedCount === 0) throw new Error(`Matched job ${input.id} no longer exists`);
}
