import "server-only";
import { inngest } from "@/inngest/client";
import prisma from "@/lib/db";
import { getMongoDatabase } from "@/lib/mongodb";
import { getOutreachCollection, type OutreachDraft } from "@/lib/outreach";
import { GMAIL_READ_SCOPE, GMAIL_SEND_SCOPE } from "@/features/executions/components/google-sheets/scope";
import { emailFromIdToken } from "@/features/google/id-token";
import { FOLLOW_UP } from "../replies";
import { DAY_MS } from "../send-limits";
import type { JobMail } from "../types";
import { MAIL_FIELDS, toJobMail, type MailRow } from "./job-mail";

/*
 * Whether a person has the app look for answers to their job emails, and how far it has looked. One document per
 * person, next to the other campaign data. The looking itself is in reply-check.ts. See documentation/JOB_REPLIES.md.
 */

export type ReplyWatch = {
    /** The person's id. */
    _id: string;
    on: boolean;
    /** Days without an answer before a follow-up is drafted; 0 for never. */
    followUpDays: number;
    /** When the next check in the background is due (ms). A check for any other time is out of date and ends at once. */
    slot?: number;
    /** Mail that arrived before this was looked at (ms). */
    checkpoint?: number;
    /** Messages opened by recent checks, so none is opened twice. */
    seen?: string[];
    /** The Google account that was read. When it changes, the search starts over in the new one. */
    mailbox?: string;
    /** Failed checks in a row. */
    failures?: number;
    lastCheckedAt?: Date;
    lastError?: string;
    /** A check is running, until then at the latest. */
    lockedUntil?: Date;
    createdAt: Date;
    updatedAt: Date;
};

const MINUTE = 60_000;
/** A check this late means the chain of checks stopped, for example because Inngest was unreachable. */
const LATE = 15 * MINUTE;
/** Opening the campaign page looks for answers itself when the last look is longer ago than this. */
const STALE = 15 * MINUTE;
/** How long after it was sent an email is watched for an answer. */
export const WATCH_DAYS = 60;
const RECENT = 30;

export const replyWatches = async () => (await getMongoDatabase()).collection<ReplyWatch>("campaign_reply_watch");

export const watchSince = (now: number) => new Date(now - WATCH_DAYS * DAY_MS);

/** The emails that reached Gmail since a time. Those from before send times were recorded count by when they were last changed. */
export const reachedGmail = (since: Date) => ({
    $or: [{ sentAt: { $gte: since } }, { status: "sent" as const, sentAt: { $exists: false }, updatedAt: { $gte: since } }],
});
export const sentTime = (draft: Pick<OutreachDraft, "sentAt" | "updatedAt">) => new Date(draft.sentAt ?? draft.updatedAt).getTime();

/** The event for a check at `slot` (ms). Inngest delivers it then, and its id makes a second one for the same time a no-op. */
export const replyCheckEvent = (userId: string, slot: number) => ({
    name: "campaign/replies.due",
    id: `campaign-replies-${userId}-${slot}`,
    ts: slot,
    data: { userId, slot },
});

/**
 * Makes sure the next check in the background comes within `delay` ms. One that was queued for later is then out of
 * date and ends by itself. Does nothing while the person has this turned off, or when a check is due by then anyway.
 */
export async function armReplyCheck(userId: string, delay = 0) {
    const now = Date.now();
    const slot = Math.ceil((now + delay) / 1000) * 1000;
    const watches = await replyWatches();
    const armed = await watches.updateOne(
        { _id: userId, on: true, $or: [{ slot: { $exists: false } }, { slot: { $gt: slot + MINUTE } }, { slot: { $lt: now - LATE } }] },
        { $set: { slot } },
    );
    if (!armed.matchedCount) return;
    try {
        await inngest.send(replyCheckEvent(userId, slot));
    } catch (error) {
        // Marks the chain as stopped, so the next email or visit to the page starts it again.
        await watches.updateOne({ _id: userId, slot }, { $unset: { slot: "" } });
        console.error("Could not queue the check for replies", error instanceof Error ? error.name : "Error");
    }
}

export async function saveReplySettings(userId: string, { on, followUpDays }: Pick<ReplyWatch, "on" | "followUpDays">) {
    const now = new Date();
    await (await replyWatches()).updateOne(
        { _id: userId },
        // Turned off, nothing is due any more. Where it had got to is kept, for when it is turned on again.
        { $set: { on, followUpDays, updatedAt: now }, $setOnInsert: { createdAt: now }, ...(on ? {} : { $unset: { slot: "" as const, lastError: "" as const } }) },
        { upsert: true },
    );
}

/**
 * The mailbox answers arrive in: the Google account the emails go out from, which is the one connected last that may
 * send. `ready` when the app may also read it.
 */
export async function replyMailbox(userId: string): Promise<{ ready: true; accountId: string; email: string | null } | { ready: false; email: string | null }> {
    const accounts = await prisma.account.findMany({
        where: { userId, providerId: "google", refreshToken: { not: null } },
        orderBy: { updatedAt: "desc" },
        select: { accountId: true, scope: true, idToken: true },
    });
    const may = (account: (typeof accounts)[number], scope: string) => (account.scope?.split(/[ ,]+/) ?? []).includes(scope);
    const sender = accounts.find((account) => may(account, GMAIL_SEND_SCOPE));
    const email = sender ? emailFromIdToken(sender.idToken) : null;
    return sender && may(sender, GMAIL_READ_SCOPE) ? { ready: true, accountId: sender.accountId, email } : { ready: false, email };
}

/** One answer in the list on the campaign page. Plain values, for a client component. */
export type ReplyRow = { jobTitle: string; company: string; mail: JobMail & { reply: NonNullable<JobMail["reply"]> } };

export type ReplyTracker = {
    on: boolean;
    followUpDays: number;
    /** The address of the mailbox, when Google shared it. */
    email: string | null;
    /** The app may read it. */
    ready: boolean;
    lastCheckedAt: string | null;
    /** Why the last check failed, or "". */
    error: string;
    /** Nobody has looked for a while, so the page does. */
    stale: boolean;
    /** Emails that wait for an answer. */
    waiting: number;
    /** The latest answers, newest first. */
    recent: ReplyRow[];
};

export async function getReplyTracker(userId: string): Promise<ReplyTracker> {
    const now = Date.now();
    const drafts = await getOutreachCollection();
    const [watch, mailbox, waiting, answered] = await Promise.all([
        (await replyWatches()).findOne({ _id: userId }),
        replyMailbox(userId),
        drafts.countDocuments({
            userId, kind: { $ne: "follow_up" }, "reply.outcome": { $nin: ["interview", "replied", "rejected", "bounced"] }, ...reachedGmail(watchSince(now)),
        }),
        drafts.find({ userId, "reply.outcome": { $in: ["interview", "replied", "rejected", "bounced"] } })
            .project<MailRow & Pick<OutreachDraft, "jobTitle" | "company">>({ ...MAIL_FIELDS, jobTitle: 1, company: 1 })
            .sort({ "reply.at": -1 })
            .limit(RECENT)
            .toArray(),
    ]);
    const followUps = answered.length
        ? await drafts.find({ userId, followsUp: { $in: answered.map((draft) => draft._id) } }).project<MailRow>(MAIL_FIELDS).toArray()
        : [];
    const on = watch?.on ?? false;
    const checked = watch?.lastCheckedAt ? new Date(watch.lastCheckedAt).getTime() : 0;
    return {
        on,
        followUpDays: watch?.followUpDays ?? FOLLOW_UP.days,
        email: mailbox.email,
        ready: mailbox.ready,
        lastCheckedAt: checked ? new Date(checked).toISOString() : null,
        error: on ? watch?.lastError ?? "" : "",
        stale: on && mailbox.ready && now - checked > STALE,
        waiting,
        recent: answered.flatMap((draft) => {
            const { reply, ...mail } = toJobMail(draft, followUps.find((followUp) => followUp.followsUp === draft._id));
            return reply ? [{ jobTitle: draft.jobTitle, company: draft.company, mail: { ...mail, reply } }] : [];
        }),
    };
}
