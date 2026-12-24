import "server-only";
import { ObjectId } from "mongodb";
import prisma from "@/lib/db";
import { getMongoDatabase } from "@/lib/mongodb";
import { inngest } from "@/inngest/client";
import { getOutreachCollection, outreachId, type OutreachDraft } from "@/lib/outreach";
import { addressesOf, preferFirst, recipientPool } from "../recipients";
import { blockedBy, describeHeld, planJobSends, type Block } from "../send-limits";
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
   * Write the draft even when every address of the job was emailed for another job. Only for a draft: sending is
   * still refused by the send rules, and the person can choose to send anyway from the draft. Used for a job the
   * person added by hand, where silently doing nothing would leave them stuck. An email of this very job that is
   * queued, being sent or sent is still left alone: writing it again would undo that.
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

/** The emails these jobs have already: queued, being sent or sent. */
async function earlierEmails(userId: string, jobIds: string[]) {
  const found = await (await getOutreachCollection())
    .find({ userId, jobId: { $in: jobIds }, kind: { $ne: "follow_up" }, $or: [{ status: { $in: ["queued", "sending", "sent"] } }, { sentAt: { $exists: true } }] })
    .project<Pick<OutreachDraft, "_id" | "jobId" | "contactEmail" | "reply">>({ jobId: 1, contactEmail: 1, reply: 1 })
    .toArray();
  const cameBack = (draft: (typeof found)[number]) => draft.reply?.outcome === "bounced";
  return {
    /** The jobs that need no other email. One that came back reached nobody, so its job can be written to at another address. */
    settled: new Set(found.filter((draft) => !cameBack(draft)).map((draft) => draft.jobId)),
    /** The addresses emails came back from, as "job:address". */
    bounced: new Set(found.filter(cameBack).map((draft) => `${draft.jobId}:${draft.contactEmail.trim().toLowerCase()}`)),
    ids: new Set(found.map((draft) => draft._id)),
  };
}

/**
 * The address each of these jobs' unsent drafts goes to now (a draft that is written or failed, never one that reached
 * Gmail), by job id. When a job has several, the latest. Writing the email again keeps the one the person chose.
 */
async function chosenAddresses(userId: string, jobIds: string[]) {
  const unsent = await (await getOutreachCollection())
    .find({ userId, jobId: { $in: jobIds }, kind: { $ne: "follow_up" }, status: { $in: ["drafted", "failed"] }, sentAt: { $exists: false } })
    .project<{ jobId: string; contactEmail?: string; updatedAt?: Date }>({ jobId: 1, contactEmail: 1, updatedAt: 1 })
    .toArray();
  const chosen = new Map<string, string>();
  for (const draft of [...unsent].sort((a, b) => new Date(a.updatedAt ?? 0).getTime() - new Date(b.updatedAt ?? 0).getTime())) {
    const email = String(draft.contactEmail ?? "").trim().toLowerCase();
    if (email) chosen.set(draft.jobId, email);
  }
  return chosen;
}

/**
 * Queues one background task per job: write a draft, or write and send. A job may store several HR addresses, but it
 * gets one email. It goes to the first address that may be emailed (or the one the person chose for an earlier draft of
 * it), and on Review drafts the person can pick another of the job's addresses (see recipients.ts).
 */
export async function runQueue(userId: string, { jobIds, provider, model, mode, credentialId, includeEmailed = false }: ResolvedQueue) {
  const db = await getMongoDatabase();
  // A job deleted from the list (in another tab, say) is not emailed.
  const jobs = await db.collection("matched_jobs").find({ _id: { $in: jobIds.map((id) => new ObjectId(id)) }, userId, deletedAt: null, hrEmails: { $exists: true, $ne: [] } }).toArray();
  if (!jobs.length) throw new QueueError("None of the selected jobs has an HR email.");

  const drafts = await getOutreachCollection();
  // Never email the same address twice, even for a different job at the same company.
  const contacted = await getContactedAddresses(userId);
  // A job that already has an email queued, being sent or sent gets no second one, whatever its other addresses.
  const { settled, bounced, ids } = await earlierEmails(userId, jobs.map((job) => String(job._id)));
  const chosen = await chosenAddresses(userId, jobs.map((job) => String(job._id)));
  // A draft is written even when all of a job's addresses were emailed for another job only when asked for (see `includeEmailed`).
  const writeEmailed = includeEmailed && mode === "prepare";
  const now = Date.now();
  const doNotContact = await getDoNotContact(userId);

  const candidates: { job: (typeof jobs)[number]; company: string; emails: string[] }[] = [];
  let skipped = 0;
  const held: Pick<Block, "code">[] = [];
  for (const job of jobs) {
    const listed = addressesOf(job.hrEmails);
    if (!listed.length) continue;
    const emails = listed.filter((email) => !bounced.has(`${job._id}:${email}`));
    if (settled.has(String(job._id)) || !emails.length) { skipped++; continue; }
    const company = String(job.company ?? "");
    const found = recipientPool(emails, {
      isBlocked: (email) => Boolean(blockedBy(doNotContact, { email, company })),
      isEmailed: (email) => contacted.has(email),
      includeEmailed: writeEmailed,
    });
    if ("left" in found) {
      if (found.left === "held") held.push({ code: "blocked" });
      else skipped++;
      continue;
    }
    candidates.push({ job, company, emails: preferFirst(found.pool, chosen.get(String(job._id))) });
  }

  let accepted: ((typeof candidates)[number] & { email: string; sendAt?: number })[];
  if (mode === "send") {
    const plan = planJobSends(candidates, await getSendHistory(userId, now), doNotContact, now);
    accepted = plan.accepted;
    const took = new Set(plan.accepted.map((item) => item.email));
    for (const item of plan.held) {
      // A job whose every address was taken by an earlier job of this same press is skipped, as one whose addresses were all emailed is.
      if (item.code === "address" && item.emails.every((email) => took.has(email))) skipped++;
      else held.push(item);
    }
  } else {
    // Writing a draft sends nothing, so only the "Never email" list applies to it; the limits apply when sending.
    // An address twice in one request is written once: the next of the job's addresses is used.
    accepted = [];
    const taken = new Set<string>();
    for (const candidate of candidates) {
      const email = candidate.emails.find((address) => !taken.has(address));
      if (email === undefined) { skipped++; continue; }
      taken.add(email);
      accepted.push({ ...candidate, email });
    }
  }

  const events = [];
  const draftIds: string[] = [];
  // One id for this press of the button, so the campaign page can list what it queued and how far each has got.
  const batchId = crypto.randomUUID();
  for (const [place, { email, job, sendAt }] of accepted.entries()) {
    // The id is made from the address a draft is first queued for. It may be taken by an email that was then sent to
    // another address and came back: that one is kept, as every email that was sent is.
    let id = outreachId(userId, String(job._id), email);
    for (let next = 2; ids.has(id); next++) id = `${outreachId(userId, String(job._id), email)}:${next}`;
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
    // One unsent draft per job: those written earlier for the job's other addresses give way to this one. A draft that
    // reached Gmail (it has a `sentAt`) is a record of a real email and is never removed.
    await drafts.deleteMany({ userId, jobId: String(job._id), _id: { $ne: id }, kind: { $ne: "follow_up" }, status: { $in: ["drafted", "failed"] }, sentAt: { $exists: false } });
    events.push({ name: "campaign/outreach.process", data: { id, userId, mode, queueId } });
    draftIds.push(id);
  }
  if (events.length) await inngest.send(events);
  const last = accepted.at(-1)?.sendAt;
  return {
    queued: events.length,
    skipped,
    held: held.length,
    heldSummary: describeHeld(held),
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
