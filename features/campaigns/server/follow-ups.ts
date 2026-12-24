import "server-only";
import { ObjectId } from "mongodb";
import { inngest } from "@/inngest/client";
import { getMongoDatabase } from "@/lib/mongodb";
import { getOutreachCollection, type OutreachDraft } from "@/lib/outreach";
import type { InReplyTo } from "@/features/executions/components/gmail-send/executor";
import { GMAIL_READ_SCOPE } from "@/features/executions/components/google-sheets/scope";
import { getGoogleAccessToken } from "@/features/google/access-token";
import { getMessage, getThreadMessages, GmailApiError } from "@/features/triggers/gmail-trigger/gmail-api";
import { headerOf } from "@/features/triggers/gmail-trigger/parse";
import { FOLLOW_UP, followUpDue, isAnswered } from "../replies";
import { checkSend, DAY_MS } from "../send-limits";
import { getDoNotContact, getSendHistory } from "./send-guard";
import { replyMailbox, sentTime } from "./reply-watch";

/*
 * Drafts follow-ups. A follow-up is a draft like any other: it waits on Review drafts, and nothing is sent until the
 * person presses Send there. It is written by the same background task as the first email (inngest/outreach.ts).
 * See documentation/JOB_REPLIES.md.
 */

/** Something the person can be told: the message is written for them. */
export class FollowUpError extends Error {}

const isDuplicate = (error: unknown) => (error as { code?: number } | null)?.code === 11000;

/**
 * Queues the writing of a follow-up to an email that was sent, and gives the id of its draft. An email gets one
 * follow-up at most: the draft's id is made from the first email's, so a second one can't be stored. With `tell` the
 * person gets a notification when it is ready.
 */
async function startFollowUp(first: OutreachDraft, now: number, { tell }: { tell: boolean }) {
    const drafts = await getOutreachCollection();
    const id = `${first._id}:follow-up`;
    const queueId = crypto.randomUUID();
    const at = new Date(now);
    try {
        await drafts.insertOne({
            _id: id, userId: first.userId, jobId: first.jobId, contactEmail: first.contactEmail,
            jobTitle: first.jobTitle, company: first.company, jobUrl: first.jobUrl,
            provider: first.provider, model: first.model, ...(first.credentialId ? { credentialId: first.credentialId } : {}),
            // They have the resume already, in the same conversation.
            attachment: { type: "none" },
            kind: "follow_up", followsUp: first._id,
            status: "queued", queueId, task: "prepare", phase: "waiting", createdAt: at, updatedAt: at,
        });
    } catch (error) {
        if (!isDuplicate(error)) throw error;
        // One that could not be written is tried again. Any other is there already.
        const again = await drafts.updateOne(
            { _id: id, userId: first.userId, status: "failed", sentAt: { $exists: false } },
            { $set: { status: "queued", queueId, phase: "waiting", error: "", updatedAt: at } },
        );
        if (!again.matchedCount) return null;
    }
    try {
        await inngest.send({ name: "campaign/outreach.process", data: { id, userId: first.userId, mode: "prepare", queueId, tell } });
    } catch (error) {
        // Nobody would write it, so it is not left behind as if someone were.
        await drafts.deleteOne({ _id: id, queueId });
        console.error("Could not queue a follow-up", error instanceof Error ? error.name : "Error");
        throw new FollowUpError("The follow-up could not be queued for writing. Try again in a few minutes.");
    }
    await drafts.updateOne({ _id: first._id, userId: first.userId }, { $set: { followUpAt: at } });
    return id;
}

/**
 * Drafts the follow-ups that are due: nobody answered for `days`, the job is still on the list, and writing to the
 * company again keeps to the campaign's own rules. Only for emails whose conversation is in the mailbox, because
 * elsewhere an answer would go unseen. A few at a time; the next check goes on with the rest.
 */
export async function draftDueFollowUps(userId: string, { token, days, now = Date.now() }: { token: string; days: number; now?: number }) {
    if (days <= 0) return 0;
    const drafts = await getOutreachCollection();
    const due = (await drafts.find({
        userId, kind: { $ne: "follow_up" }, followUpAt: { $exists: false }, gmailThreadId: { $nin: ["", null as unknown as string] },
        sentAt: { $gte: new Date(now - (days + FOLLOW_UP.windowDays) * DAY_MS), $lte: new Date(now - days * DAY_MS) },
    }).sort({ sentAt: 1 }).toArray()).filter((draft) => followUpDue({ sentAt: sentTime(draft), reply: draft.reply, followUpAt: draft.followUpAt }, days, now));
    if (!due.length) return 0;

    const today = await drafts.countDocuments({ userId, kind: "follow_up", createdAt: { $gte: new Date(now - DAY_MS) } });
    const room = Math.min(FOLLOW_UP.perCheck, FOLLOW_UP.perDay - today);
    if (room <= 0) return 0;

    const [jobs, history, doNotContact] = await Promise.all([
        (await getMongoDatabase()).collection("matched_jobs")
            .find({ _id: { $in: due.filter((draft) => ObjectId.isValid(draft.jobId)).map((draft) => new ObjectId(draft.jobId)) }, userId, deletedAt: null })
            .project<{ _id: ObjectId }>({ _id: 1 })
            .toArray(),
        getSendHistory(userId, now),
        getDoNotContact(userId),
    ]);
    const listed = new Set(jobs.map((job) => String(job._id)));

    let drafted = 0;
    for (const first of due) {
        if (drafted >= room) break;
        if (!listed.has(first.jobId)) continue;
        if (checkSend({ email: first.contactEmail, company: first.company }, history, doNotContact, now)) continue;
        const messages = await getThreadMessages(token, first.gmailThreadId!).catch((error) => {
            if (error instanceof GmailApiError && error.status === 404) return null;
            throw error;
        });
        if (!messages) {
            await drafts.updateOne({ _id: first._id, userId }, { $set: { gmailThreadId: "" } });
            continue;
        }
        // The person already wrote again from Gmail.
        if (messages.some((message) => message.id !== first.gmailMessageId && message.labelIds?.includes("SENT"))) {
            await drafts.updateOne({ _id: first._id, userId }, { $set: { followUpAt: new Date(now) } });
            continue;
        }
        if (await startFollowUp(first, now, { tell: true })) drafted++;
    }
    return drafted;
}

/**
 * What puts a follow-up into the conversation of the first email. Undefined when Gmail can't say, because reading mail
 * is no longer allowed or the email was deleted; the follow-up then goes out as an email of its own.
 */
export async function conversationOf(userId: string, first: Pick<OutreachDraft, "gmailMessageId" | "gmailThreadId">): Promise<InReplyTo | undefined> {
    const { gmailMessageId, gmailThreadId: threadId } = first;
    if (!gmailMessageId || !threadId) return undefined;
    try {
        const mailbox = await replyMailbox(userId);
        if (!mailbox.ready) return undefined;
        const token = await getGoogleAccessToken(userId, GMAIL_READ_SCOPE, "Reading mail is not allowed.", { accountId: mailbox.accountId });
        const message = await getMessage(token, gmailMessageId, "metadata", ["Message-ID", "Message-Id"]);
        const messageId = headerOf(message.payload, "message-id")?.trim();
        return messageId && /^<[^<>\s]+>$/.test(messageId) ? { threadId, messageId } : undefined;
    } catch (error) {
        console.error("Could not look up the first email of a follow-up", error instanceof Error ? error.name : "Error");
        return undefined;
    }
}

/** Drafts a follow-up because the person asked for it, however long ago the first email went out. */
export async function requestFollowUp(userId: string, id: string) {
    const first = await (await getOutreachCollection()).findOne({ _id: id, userId, kind: { $ne: "follow_up" } });
    if (!first || (first.status !== "sent" && !first.sentAt) || !first.body) throw new FollowUpError("That email was not found.");
    if (isAnswered(first.reply)) throw new FollowUpError("They answered this email. Continue the conversation in Gmail.");
    const draftId = await startFollowUp(first, Date.now(), { tell: false });
    if (!draftId) throw new FollowUpError("This email has a follow-up already.");
    return draftId;
}
