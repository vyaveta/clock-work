import "server-only";
import { inngest } from "@/inngest/client";
import { isBanned } from "@/lib/account-policy";
import { getOutreachCollection, type OutreachDraft } from "@/lib/outreach";
import { GMAIL_READ_SCOPE } from "@/features/executions/components/google-sheets/scope";
import { getGoogleAccessToken } from "@/features/google/access-token";
import { notifyJobReply } from "@/features/notifications/server/service";
import { getMessage, GmailApiError, listMessages } from "@/features/triggers/gmail-trigger/gmail-api";
import { isAnswered, mergeReply, type MailReply } from "../replies";
import { DAY_MS } from "../send-limits";
import { draftDueFollowUps } from "./follow-ups";
import { addDoNotContact } from "./profile";
import { scanMailbox, SCAN_HEADERS, type Mailbox, type SentMail } from "./reply-scan";
import { reachedGmail, replyCheckEvent, replyMailbox, replyWatches, sentTime, watchSince, type ReplyWatch } from "./reply-watch";

/*
 * Looks in Gmail for answers to a person's job emails and notes what they came to. Runs in the background about once an
 * hour (a chain of delayed events, like the Gmail trigger's), when the person presses Check now, when they open the
 * campaign page after a while, and right before a follow-up goes out. See documentation/JOB_REPLIES.md.
 */

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** A check that was cut off holds the next one back this long at most. */
const LEASE = 3 * MINUTE;
/** A search looks back this far before the last one, for mail Gmail was slow to list. */
const OVERLAP = 30 * MINUTE;
const MAX_SEEN = 2000;
/** Older answers are noted without a notification: turning this on would otherwise announce weeks of them at once. */
const NEWS = 2 * DAY_MS;
/** After this long without an email of ours, answers get rare, and so do the checks. */
const QUIET = 14 * DAY_MS;

export type CheckResult =
    | { state: "off" }
    | { state: "busy" }
    | { state: "failed"; error: string; failures: number }
    | {
        state: "done";
        /** Emails an answer or a failure was noted for. */
        found: number;
        /** Follow-ups that are being written. */
        followUps: number;
        /** Some mail is left for the next check. */
        more: boolean;
        /** Emails that are watched, and when the last of them went out. */
        watched: number;
        lastSentAt: number;
    };

/** What went wrong, for the campaign page. The Gmail helper words a missing permission for the trigger's settings. */
function problemOf(error: unknown) {
    if (error instanceof GmailApiError && (error.status === 401 || /not allowed to read/.test(error.message))) {
        return "Google doesn't let the app read your mail any more. Connect Google again.";
    }
    return error instanceof Error && error.message ? error.message : "Could not read Gmail.";
}

const gmailMailbox = (token: string): Mailbox => ({
    list: async (query) => (await listMessages(token, query, { pages: 20, pageSize: 500, spam: true })).messages,
    get: (id, format) => getMessage(token, id, format, SCAN_HEADERS).catch((error) => {
        // Deleted since it was listed.
        if (error instanceof GmailApiError && error.status === 404) return null;
        throw error;
    }),
});

type Sent = Pick<OutreachDraft, "_id" | "jobId" | "contactEmail" | "jobTitle" | "company" | "subject" | "body" | "sentAt" | "updatedAt" | "gmailMessageId" | "gmailThreadId" | "kind" | "followsUp">;

/**
 * The emails to look for answers to: those sent lately, with their follow-ups, and older ones that were followed up
 * lately, because an answer to a follow-up belongs to the first email.
 */
async function watchedEmails(userId: string, since: Date) {
    const drafts = await getOutreachCollection();
    const followUps = await drafts.find({ userId, kind: "follow_up", $or: [{ createdAt: { $gte: since } }, { sentAt: { $gte: since } }] })
        .project<Pick<OutreachDraft, "_id" | "followsUp">>({ followsUp: 1 })
        .toArray();
    const followed = followUps.map((draft) => draft.followsUp).filter((id) => id !== undefined);
    return drafts.find({ userId, $or: [...reachedGmail(since).$or, { _id: { $in: followed } }] })
        .project<Sent>({ jobId: 1, contactEmail: 1, jobTitle: 1, company: 1, subject: 1, body: 1, sentAt: 1, updatedAt: 1, gmailMessageId: 1, gmailThreadId: 1, kind: 1, followsUp: 1 })
        .toArray();
}

/** Looks up the conversations of emails that don't know theirs: those sent before the app noted it, or after another mailbox was connected. */
async function findThreads(userId: string, token: string, sent: Sent[]) {
    const missing = sent.filter((draft) => draft.gmailThreadId === undefined);
    if (!missing.length) return;
    const oldest = Math.min(...missing.map(sentTime));
    const { messages } = await listMessages(token, `in:sent after:${Math.floor(oldest / 1000) - 3600}`, { pages: 20, pageSize: 500 });
    const threads = new Map(messages.map((message) => [message.id, message.threadId]));
    const drafts = await getOutreachCollection();
    for (const draft of missing) {
        draft.gmailThreadId = threads.get(draft.gmailMessageId ?? "") ?? "";
        await drafts.updateOne({ _id: draft._id, userId }, { $set: { gmailThreadId: draft.gmailThreadId } });
    }
}

/** The first emails, each with the conversations and words of its follow-up as well. */
function toSentMails(sent: Sent[]): SentMail[] {
    const followUps = new Map(sent.filter((draft) => draft.followsUp).map((draft) => [draft.followsUp!, draft]));
    return sent.filter((draft) => draft.kind !== "follow_up").map((draft) => {
        const all = [draft, followUps.get(draft._id)].filter((item) => item !== undefined);
        return {
            id: draft._id,
            to: draft.contactEmail,
            jobTitle: draft.jobTitle,
            subject: draft.subject ?? "",
            texts: all.map((item) => item.body ?? ""),
            sentAt: sentTime(draft),
            threads: [...new Set(all.map((item) => item.gmailThreadId ?? "").filter(Boolean))],
        };
    });
}

async function check(userId: string, watch: ReplyWatch, startedAt: number, followUps: boolean): Promise<Extract<CheckResult, { state: "done" }>> {
    const mailbox = await replyMailbox(userId);
    if (!mailbox.ready) throw new Error("Allow the app to read your mail: connect Google again and tick the box for reading email.");
    const drafts = await getOutreachCollection();
    // Conversations have other ids in another mailbox, so everything found in the old one is looked up again.
    const moved = Boolean(watch.mailbox) && watch.mailbox !== mailbox.accountId;
    if (moved) await drafts.updateMany({ userId, gmailThreadId: { $exists: true } }, { $unset: { gmailThreadId: "" } });

    const sent = await watchedEmails(userId, watchSince(startedAt));
    const token = sent.length ? await getGoogleAccessToken(userId, GMAIL_READ_SCOPE, "Allow the app to read your mail first.", { accountId: mailbox.accountId }) : "";
    await findThreads(userId, token, sent);
    const mails = toSentMails(sent);

    const known = !moved && watch.checkpoint;
    const seen = known ? watch.seen ?? [] : [];
    const { answers, opened, more } = await scanMailbox(gmailMailbox(token), mails, {
        since: known ? known - OVERLAP : Math.min(startedAt, ...mails.map((mail) => mail.sentAt)),
        seen,
        own: mailbox.email ?? "",
    });

    const byId = new Map(sent.map((draft) => [draft._id, draft]));
    const news = new Map<string, MailReply>();
    for (const { mail, reply, block } of answers) {
        // Read again here: the person may have just chosen the outcome themselves.
        const current = await drafts.findOne({ _id: mail.id, userId }, { projection: { reply: 1 } });
        const merged = current && mergeReply(current.reply, reply);
        if (!merged) continue;
        const next: MailReply = block ? { ...merged, blocked: true } : merged;
        // Before the answer is stored: if something fails in between, the next check finds the answer new and does both.
        if (block) await addDoNotContact(userId, [mail.to]);
        // `updatedAt` stays as it is: for old emails it is the time they were sent. An outcome the person chose in
        // this very moment is not written over.
        const mine = merged.by === "you" ? {} : { "reply.by": { $ne: "you" as const } };
        if (!(await drafts.updateOne({ _id: mail.id, userId, ...mine }, { $set: { reply: next } })).matchedCount) continue;
        news.set(mail.id, next);
        // There is nothing left to follow up. One that is on its way out is stopped by the sender.
        if (isAnswered(next)) await drafts.deleteMany({ userId, followsUp: mail.id, status: { $in: ["drafted", "failed"] }, sentAt: { $exists: false } });
    }
    for (const [id, reply] of news) {
        const draft = byId.get(id);
        if (!draft || !isAnswered(reply) || startedAt - reply.at.getTime() > NEWS) continue;
        await notifyJobReply({ userId, messageId: reply.messageId ?? id, outcome: reply.outcome, jobTitle: draft.jobTitle, company: draft.company, email: draft.contactEmail, excerpt: reply.excerpt });
    }

    // With mail left to look at, someone may have answered after all.
    const written = followUps && !more && watch.followUpDays > 0 && token ? await draftDueFollowUps(userId, { token, days: watch.followUpDays, now: startedAt }) : 0;

    await (await replyWatches()).updateOne({ _id: userId }, {
        $set: {
            mailbox: mailbox.accountId,
            // The next check starts where this one did, unless some mail was left: then it goes over the same time again.
            checkpoint: more ? (known || Math.min(startedAt, ...mails.map((mail) => mail.sentAt)) + OVERLAP) : startedAt,
            seen: [...seen, ...opened].slice(-MAX_SEEN),
            failures: 0,
            lastCheckedAt: new Date(startedAt),
        },
        $unset: { lastError: "" },
    });
    return { state: "done", found: news.size, followUps: written, more, watched: mails.length, lastSentAt: Math.max(0, ...sent.map(sentTime)) };
}

/**
 * Looks for answers now. One check per person at a time: another gets "busy". A check that goes wrong is noted for the
 * campaign page and tried again later; it never throws. Follow-ups are drafted afterwards unless `followUps` is off.
 */
export async function checkReplies(userId: string, { followUps = true } = {}): Promise<CheckResult> {
    const watches = await replyWatches();
    const startedAt = Date.now();
    const lockedUntil = new Date(startedAt + LEASE);
    const watch = await watches.findOneAndUpdate(
        { _id: userId, on: true, $or: [{ lockedUntil: { $exists: false } }, { lockedUntil: { $lt: new Date(startedAt) } }] },
        { $set: { lockedUntil } },
        { returnDocument: "after" },
    );
    if (!watch) return { state: (await watches.findOne({ _id: userId }))?.on ? "busy" : "off" };
    try {
        return await check(userId, watch, startedAt, followUps);
    } catch (error) {
        const failures = (watch.failures ?? 0) + 1;
        const message = problemOf(error);
        await watches.updateOne({ _id: userId }, { $set: { failures, lastError: message, lastCheckedAt: new Date(startedAt) } });
        return { state: "failed", error: message, failures };
    } finally {
        await watches.updateOne({ _id: userId, lockedUntil }, { $unset: { lockedUntil: "" } });
    }
}

/** How long until the next check in the background, or null when there is nothing to wait for. */
export function nextCheckDelay(result: CheckResult, now: number) {
    if (result.state === "off") return null;
    if (result.state === "busy") return 10 * MINUTE;
    // Each failure in a row doubles the wait, up to six hours.
    if (result.state === "failed") return Math.min(HOUR * 2 ** Math.min(result.failures - 1, 3), 6 * HOUR);
    if (result.more) return MINUTE;
    if (!result.watched) return null;
    return now - result.lastSentAt < QUIET ? HOUR : 3 * HOUR;
}

/** One check in the background, and the next one queued. The next email starts the chain again when it has ended. */
export async function runReplyCheck(userId: string, slot: number) {
    const watches = await replyWatches();
    const watch = await watches.findOne({ _id: userId });
    if (!watch?.on) return { stopped: "Looking for replies is turned off" };
    if (watch.slot !== slot) return { stopped: "A newer check replaced this one" };
    // Nobody's mail is read while they are banned. Their next email after that starts the checks again.
    const result: CheckResult = await isBanned(userId) ? { state: "off" } : await checkReplies(userId);
    const now = Date.now();
    const delay = nextCheckDelay(result, now);
    if (delay === null) {
        await watches.updateOne({ _id: userId, slot }, { $unset: { slot: "" } });
        return { ...result, next: null };
    }
    // Queued before it is noted: if noting it fails, the step runs again and the extra event finds itself out of date.
    const next = Math.ceil((now + delay) / 1000) * 1000;
    await inngest.send(replyCheckEvent(userId, next));
    await watches.updateOne({ _id: userId, slot }, { $set: { slot: next } });
    return { ...result, next: new Date(next).toISOString() };
}
