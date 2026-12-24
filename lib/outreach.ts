import "server-only";
import { ObjectId } from "mongodb";
import { getMongoDatabase } from "@/lib/mongodb";
import type { MailReply } from "@/features/campaigns/replies";

export type OutreachDraft = {
  _id: string;
  userId: string;
  jobId: string;
  /**
   * The address this email goes to. A job stores several HR addresses but gets one email (one draft), so this is the
   * one it goes to now: the first usable address when it was queued, or the one the person picked on Review drafts.
   * The `_id` is made from the address the draft was first queued for and does not change when this does.
   */
  contactEmail: string;
  jobTitle: string;
  company: string;
  jobUrl: string;
  provider: "gemini" | "groq";
  model: string;
  /** The user's saved AI key; without one the server key is used. */
  credentialId?: string;
  /** What to attach when sending; missing means the campaign resume. */
  attachment?: { type: "resume" } | { type: "none" } | { type: "file"; fileId: string; fileName: string };
  status: "queued" | "drafted" | "sending" | "sent" | "failed";
  /** When a queued email is due to go out; unset for drafting only. */
  sendAt?: Date;
  /** Set as soon as Gmail accepts the message. */
  sentAt?: Date;
  /** Which queueing this is, so a run that was stopped cannot send after the draft is queued again. */
  queueId?: string;
  /**
   * Set when the person chose "Send anyway" for this queueing: the sender skips the repeat-contact rules (an
   * address emailed before, the limit per company). The Never email list still applies.
   */
  sendAnyway?: boolean;
  /**
   * What the queue panel on the campaign page reads. One `batchId` per press of Write drafts or Write & send, the
   * `task` that press was for, when it was queued (`queuedAt`) and the place in line (`queueOrder`). `phase` is how
   * far the writing has got: set to "waiting" when queued, "writing" as the AI starts, "written" when it is done.
   * Drafts queued before these existed have none of them and are simply not shown in the panel.
   */
  batchId?: string;
  task?: "prepare" | "send";
  queuedAt?: Date;
  queueOrder?: number;
  phase?: "waiting" | "writing" | "written";
  subject?: string;
  body?: string;
  error?: string;
  gmailMessageId?: string;
  /** The Gmail conversation it is in, which is how an answer is recognised. "" when the mailbox no longer has it. */
  gmailThreadId?: string;
  /** What came back for it. Written without touching `updatedAt`, which is the send time of emails that have no `sentAt`. */
  reply?: MailReply;
  /** A second email to someone who didn't answer the first. Without it, this is the application itself. */
  kind?: "follow_up";
  /** The email a follow-up goes after. */
  followsUp?: string;
  /** On the first email: when its follow-up was drafted. It gets no second one, also when that draft was deleted. */
  followUpAt?: Date;
  /** No AI could be reached, so the follow-up has the app's own words. */
  fromTemplate?: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export const getOutreachCollection = async () =>
  (await getMongoDatabase()).collection<OutreachDraft>("outreach_drafts");

export function outreachId(userId: string, jobId: string, email: string) {
  return [userId, jobId, email.toLowerCase()].join(":");
}

export async function listOutreachDrafts(userId: string) {
  const collection = await getOutreachCollection();
  return collection.find({ userId }).sort({ updatedAt: -1 }).limit(500).toArray();
}

export async function markJobMailSent(userId: string, jobId: string, sentAt: Date) {
  const db = await getMongoDatabase();
  await db.collection("matched_jobs").updateOne(
    { _id: new ObjectId(jobId), userId },
    { $set: { emailSent: true, emailSentAt: sentAt } },
  );
}
