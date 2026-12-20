import "server-only";
import { ObjectId } from "mongodb";
import prisma from "@/lib/db";
import { getMongoDatabase } from "@/lib/mongodb";
import { inngest } from "@/inngest/client";
import { getOutreachCollection, outreachId } from "@/lib/outreach";
import { blockedBy, describeHeld, planSends, type Block } from "../send-limits";
import { listingLink } from "../manual-job";
import { getCampaignProfile } from "./profile";
import { getContactedAddresses, getDoNotContact, getSendHistory } from "./send-guard";

/** Something the person can fix: the message is written for them, `status` is the HTTP answer. */
export class QueueError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

export type QueueRequest = {
  jobIds: string[];
  provider: "gemini" | "groq";
  model: string;
  mode: "prepare" | "send";
  /** It comes from the browser, so it is checked: it must be the person's own credential for this provider. */
  credentialId?: unknown;
  /**
   * Write the draft even for an address that was emailed for another job. Only for a draft: sending is still refused
   * by the send rules, and the person can choose to send anyway from the draft. Used for a job the person added by
   * hand, where silently doing nothing would leave them stuck. An email of this very job that is queued, being sent
   * or sent is still left alone: writing it again would undo that.
   */
  includeEmailed?: boolean;
};

export type ResolvedQueue = Omit<QueueRequest, "credentialId"> & { credentialId?: string };

/**
 * The checks that don't need a job: the AI credential is the person's own, their name is there for the signature, and
 * there is a resume to send. Done first, so a job is not saved for a request that was going to be refused.
 */
export async function resolveQueue(userId: string, request: QueueRequest): Promise<ResolvedQueue> {
  const { credentialId: chosen, ...rest } = request;
  let credentialId: string | undefined;
  if (typeof chosen === "string" && chosen) {
    const owned = await prisma.credential.findFirst({ where: { id: chosen, userId, type: request.provider === "gemini" ? "GEMINI" : "GROQ" }, select: { id: true } });
    if (!owned) throw new QueueError("That AI credential was not found.");
    credentialId = owned.id;
  }
  if (!(await getCampaignProfile(userId)).name) throw new QueueError("Add your name in Your details first.");
  if (request.mode === "send" && !await prisma.resumeAsset.findUnique({ where: { userId }, select: { id: true } })) {
    throw new QueueError("Upload your resume before sending.");
  }
  return { ...rest, credentialId };
}

/** The emails of these jobs that are queued, being sent or sent: the ids of their drafts. */
async function settledDraftIds(userId: string, jobIds: string[]) {
  const found = await (await getOutreachCollection())
    .find({ userId, jobId: { $in: jobIds }, $or: [{ status: { $in: ["queued", "sending", "sent"] } }, { sentAt: { $exists: true } }] })
    .project<{ _id: string }>({ _id: 1 })
    .toArray();
  return new Set(found.map((draft) => draft._id));
}

/** Queues one background task per job and HR address: write a draft, or write and send. */
export async function runQueue(userId: string, { jobIds, provider, model, mode, credentialId, includeEmailed = false }: ResolvedQueue) {
  const db = await getMongoDatabase();
  // A job deleted from the list (in another tab, say) is not emailed.
  const jobs = await db.collection("matched_jobs").find({ _id: { $in: jobIds.map((id) => new ObjectId(id)) }, userId, deletedAt: null, hrEmails: { $exists: true, $ne: [] } }).toArray();
  if (!jobs.length) throw new QueueError("None of the selected jobs has an HR email.");

  const drafts = await getOutreachCollection();
  // Never email the same address twice, even for a different job at the same company.
  const contacted = await getContactedAddresses(userId);
  // A draft for an address emailed for another job is only written when asked for (see `includeEmailed`).
  const writeEmailed = includeEmailed && mode === "prepare";
  const settled = writeEmailed ? await settledDraftIds(userId, jobs.map((job) => String(job._id))) : new Set<string>();
  const candidates = [];
  const seen = new Set<string>();
  let skipped = 0;
  for (const job of jobs) {
    for (const email of [...new Set((job.hrEmails as string[]).map((value) => value.toLowerCase()))]) {
      const emailed = writeEmailed ? settled.has(outreachId(userId, String(job._id), email)) : contacted.has(email);
      // An address twice in one request is written once.
      if (emailed || seen.has(email)) { skipped++; continue; }
      seen.add(email);
      candidates.push({ email, company: job.company as string, job });
    }
  }

  const now = Date.now();
  const doNotContact = await getDoNotContact(userId);
  // Writing a draft sends nothing, so only the "Never email" list applies to it; the limits apply when sending.
  const plan: { accepted: ((typeof candidates)[number] & { sendAt?: number })[]; held: Pick<Block, "code">[] } = mode === "send"
    ? planSends(candidates, await getSendHistory(userId, now), doNotContact, now)
    : {
      accepted: candidates.filter((candidate) => !blockedBy(doNotContact, candidate)),
      held: candidates.filter((candidate) => blockedBy(doNotContact, candidate)).map(() => ({ code: "blocked" as const })),
    };

  const events = [];
  const draftIds: string[] = [];
  // One id for this press of the button, so the campaign page can list what it queued and how far each has got.
  const batchId = crypto.randomUUID();
  for (const [place, { email, job, sendAt }] of plan.accepted.entries()) {
    const id = outreachId(userId, String(job._id), email);
    const queueId = crypto.randomUUID();
    await drafts.updateOne({ _id: id }, {
      $set: {
        userId, jobId: String(job._id), contactEmail: email, jobTitle: job.title, company: job.company, jobUrl: listingLink(job),
        provider, model, credentialId, status: "queued", queueId, error: "", updatedAt: new Date(now),
        batchId, task: mode, queuedAt: new Date(now), queueOrder: place, phase: "waiting",
        ...(sendAt ? { sendAt: new Date(sendAt) } : {}),
      },
      // A queueing from here never carries an earlier "Send anyway": only the drafts page makes that choice.
      $unset: { sendAnyway: "", ...(sendAt ? {} : { sendAt: "" }) },
      $setOnInsert: { createdAt: new Date(now) },
    }, { upsert: true });
    events.push({ name: "campaign/outreach.process", data: { id, userId, mode, queueId } });
    draftIds.push(id);
  }
  if (events.length) await inngest.send(events);
  const last = plan.accepted.at(-1)?.sendAt;
  return {
    queued: events.length,
    skipped,
    held: plan.held.length,
    heldSummary: describeHeld(plan.held),
    /** Minutes until the last one is due, so the page can say how long it takes. */
    minutes: last ? Math.ceil((last - now) / 60_000) : 0,
    /** The ids of the drafts that were queued, for a page that follows one. */
    draftIds,
  };
}

/** Everything in one go, for a request that has its jobs already. */
export async function queueOutreach(userId: string, request: QueueRequest) {
  return runQueue(userId, await resolveQueue(userId, request));
}
