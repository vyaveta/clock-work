import "server-only";
import prisma from "@/lib/db";
import { ExecutionStatus, NotificationType } from "@/lib/generated/prisma/enums";
import { headlineOf, jobName, type ReplyOutcome } from "@/features/campaigns/replies";
import { describeReset, type LimitHit } from "@/features/executions/limits";
import { isProfilePublic } from "@/features/explore/server/public-data";
import { NOTIFICATION_KEEP_DAYS, PUSH_COOLDOWN_MS } from "../lib/constants";
import { clip, renderNotification, type RenderInput, type Rendered } from "../lib/copy";
import { channelsFor } from "../lib/types";
import { afterResponse } from "./after";
import { isPushConfigured, sendPushToUser } from "./push";

/**
 * Makes notifications. Every function here is safe to call from anywhere (a tRPC procedure, the workflow
 * runner) because none of them ever throws: a notification that can't be made is logged and dropped, and
 * never costs anybody a follow, a star or a run. Each one first reads the person's own settings, so
 * a type they switched off is never recorded, and a push only goes to people who also asked for push.
 * See documentation/NOTIFICATIONS.md.
 */

/** Nothing known about an event; each kind fills in what it has. */
const BLANK: RenderInput = {
    type: NotificationType.FOLLOW,
    count: 1,
    subject: null,
    detail: null,
    executionId: null,
    actor: null,
    publicId: null,
    announcement: null,
};

type Draft = {
    type: NotificationType;
    /** Who is told. */
    userId: string;
    /** Names the event. The same key never makes a second notification for a person, so a retry or a double click is harmless. */
    dedupeKey: string;
    /** Names this occurrence when it joins an unread notification instead of making one (see `merge`). Defaults to `dedupeKey`. */
    eventKey?: string;
    /** Add to the person's unread notification about the same workflow, if there is one, instead of making another. */
    merge?: boolean;
    /** The same for a kind that is about no workflow: all of them add up in one while it is unread. */
    mergeAll?: boolean;
    fields: {
        actorId?: string;
        workflowId?: string | null;
        subject?: string | null;
        executionId?: string | null;
        detail?: string | null;
    };
    /** What it says, for a push. `count` is how many events the notification stands for now. */
    text: (count: number) => Rendered;
    /** Only these of the person's devices get a push, by id. Left out: all of them. */
    devices?: string[] | null;
};

const isUniqueViolation = (error: unknown) => (error as { code?: string } | null)?.code === "P2002";
const isMissingRecord = (error: unknown) => (error as { code?: string } | null)?.code === "P2025";

/** `join` found that this very event is already counted in the open notification. */
const DUPLICATE = Symbol("duplicate");

/** Runs one way of making a notification, and keeps whatever goes wrong from reaching the caller. */
async function attempt(label: string, work: () => Promise<void>) {
    try {
        await work();
    } catch (error) {
        console.error(`Notifications: could not record a ${label} notification`, error);
    }
}

async function deliver(draft: Draft) {
    const saved = await prisma.notificationPreference.findUnique({
        where: { userId_type: { userId: draft.userId, type: draft.type } },
        select: { inApp: true, push: true },
    });
    const channels = channelsFor(draft.type, saved);
    if (!channels.inApp) return;

    const now = new Date();
    const eventKey = draft.eventKey ?? draft.dedupeKey;
    // While a notification of this kind about this workflow is unread it stays "open", and the next event joins it.
    // The database allows one open notification for each key, so events that arrive at the same moment can't each make one.
    const mergeKey = draft.mergeAll ? draft.type : draft.merge && draft.fields.workflowId ? `${draft.type}:${draft.fields.workflowId}` : null;

    /** Adds the event to the open notification. Null when there is none, `DUPLICATE` when this event is already counted in it. */
    const join = async () => {
        if (!mergeKey) return null;
        const open = await prisma.notification.findUnique({
            where: { userId_mergeKey: { userId: draft.userId, mergeKey } },
            select: { id: true, lastEventKey: true },
        });
        if (!open) return null;
        // The same event again (a retried step) adds nothing.
        if (open.lastEventKey === eventKey) return DUPLICATE;
        try {
            return await prisma.notification.update({
                // Only while it is still unread: if it was read a moment ago, this event is news for a new notification.
                where: { id: open.id, readAt: null },
                data: {
                    count: { increment: 1 },
                    occurredAt: now,
                    lastEventKey: eventKey,
                    executionId: draft.fields.executionId ?? null,
                    detail: draft.fields.detail ?? null,
                },
                select: { id: true, count: true },
            });
        } catch (error) {
            if (isMissingRecord(error)) return null;
            throw error;
        }
    };

    let row: { id: string; count: number } | null = null;
    let created = false;
    const joined = await join();
    if (joined === DUPLICATE) return;
    row = joined;

    if (!row) {
        try {
            row = await prisma.notification.create({
                data: {
                    userId: draft.userId,
                    type: draft.type,
                    dedupeKey: draft.dedupeKey,
                    mergeKey,
                    lastEventKey: eventKey,
                    occurredAt: now,
                    ...draft.fields,
                },
                select: { id: true, count: true },
            });
            created = true;
        } catch (error) {
            if (!isUniqueViolation(error)) throw error;
            // Already there: this very event arrived twice, or another run of the same workflow was recorded a
            // moment ago. In that case this one joins it.
            const again = await join();
            if (!again || again === DUPLICATE) return;
            row = again;
        }
    }

    // Old notifications go when a new one arrives, so nobody needs a clean-up job.
    if (created) {
        await prisma.notification.deleteMany({
            where: { userId: draft.userId, occurredAt: { lt: new Date(now.getTime() - NOTIFICATION_KEEP_DAYS * 24 * 60 * 60_000) } },
        });
    }

    if (!channels.push || !isPushConfigured()) return;
    // Claiming the push first makes it go out once, however many events arrive together or are retried.
    const claimed = await prisma.notification.updateMany({
        where: {
            id: row.id,
            OR: [{ pushedAt: null }, { pushedAt: { lt: new Date(now.getTime() - PUSH_COOLDOWN_MS) } }],
        },
        data: { pushedAt: now },
    });
    if (claimed.count !== 1) return;

    const text = draft.text(row.count);
    const notificationId = row.id;
    await afterResponse(() => sendPushToUser(draft.userId, {
        title: text.title,
        body: text.body,
        url: text.href ?? "/notifications",
        tag: notificationId,
    }, draft.devices));
}

/** The person who did something, as someone else may see them: null when their profile is private or they are gone. */
async function visibleActor(actorId: string) {
    const user = await prisma.user.findUnique({
        where: { id: actorId },
        select: { id: true, name: true, banned: true, profile: { select: { isPublic: true } } },
    });
    if (!user || user.banned || !isProfilePublic(user.profile)) return null;
    return { id: user.id, name: user.name };
}

/** Tells `recipientId` that `actorId` followed them. Once for each pair, however often they follow and unfollow. */
export function notifyFollow(input: { recipientId: string; actorId: string }) {
    return attempt("follow", async () => {
        if (input.recipientId === input.actorId) return;
        const actor = await visibleActor(input.actorId);
        await deliver({
            type: NotificationType.FOLLOW,
            userId: input.recipientId,
            dedupeKey: `follow:${input.actorId}`,
            fields: { actorId: input.actorId },
            text: () => renderNotification({ ...BLANK, type: NotificationType.FOLLOW, actor }),
        });
    });
}

/** Tells a workflow's owner that someone starred it. Once for each person and workflow. */
export function notifyStar(input: { recipientId: string; actorId: string; workflowId: string; workflowName: string; publicId: string | null }) {
    return attempt("star", async () => {
        if (input.recipientId === input.actorId) return;
        const actor = await visibleActor(input.actorId);
        await deliver({
            type: NotificationType.STAR,
            userId: input.recipientId,
            dedupeKey: `star:${input.actorId}:${input.workflowId}`,
            fields: { actorId: input.actorId, workflowId: input.workflowId, subject: input.workflowName },
            text: () => renderNotification({
                ...BLANK,
                type: NotificationType.STAR,
                subject: input.workflowName,
                actor,
                publicId: input.publicId,
            }),
        });
    });
}

/**
 * Tells a workflow's owner how a run ended. Only runs of a workflow count (not campaign emails), and only
 * a failure or a success: a run someone cancelled is not news. While a notification about the same workflow
 * is unread, the next run adds to it ("failed 5 times") instead of making another.
 */
export function notifyRunFinished(input: {
    userId: string;
    runId: string;
    executionId: string;
    workflowId: string | null;
    title: string;
    status: ExecutionStatus;
    error?: string | null;
}) {
    return attempt("run", async () => {
        const type = input.status === ExecutionStatus.FAILED
            ? NotificationType.RUN_FAILED
            : input.status === ExecutionStatus.SUCCESS ? NotificationType.RUN_SUCCEEDED : null;
        if (!type) return;
        const detail = type === NotificationType.RUN_FAILED && input.error ? clip(input.error, 300) || null : null;
        await deliver({
            type,
            userId: input.userId,
            dedupeKey: `run:${input.runId}`,
            merge: true,
            fields: { workflowId: input.workflowId, subject: input.title, executionId: input.executionId, detail },
            text: (count) => renderNotification({
                ...BLANK,
                type,
                count,
                subject: input.title,
                detail,
                executionId: input.executionId,
            }),
        });
    });
}

/**
 * Tells a workflow's owner, and the admins whose computer it is, that the job search computer is off. While
 * the owner's notification is unread, the next one about the same workflow joins it. Admins hear it at most
 * once a day, without the name of someone else's workflow.
 */
export function notifyJobSearchComputer(input: {
    userId: string;
    adminIds: string[];
    workflowId: string;
    workflowName: string;
    executionId: string | null;
    /** Names this occurrence, so a repeated step never notifies twice. */
    runKey: string;
    detail: string;
}) {
    const type = NotificationType.JOB_SEARCH_WAITING;
    const tell = (draft: Pick<Draft, "userId" | "dedupeKey" | "merge" | "fields">) => attempt("job search", () => deliver({
        type,
        ...draft,
        text: (count) => renderNotification({
            ...BLANK,
            type,
            count,
            subject: draft.fields.subject ?? null,
            detail: draft.fields.detail ?? null,
            executionId: draft.fields.executionId ?? null,
        }),
    }));
    const day = new Date().toISOString().slice(0, 10);
    return Promise.all([
        tell({
            userId: input.userId,
            dedupeKey: `job-wait:${input.runKey}`,
            merge: true,
            fields: { workflowId: input.workflowId, subject: input.workflowName, executionId: input.executionId, detail: input.detail },
        }),
        ...input.adminIds.map((userId) => tell({ userId, dedupeKey: `job-wait-admin:${day}`, fields: { detail: "Someone else's job search needs it." } })),
    ]);
}

/** Tells someone what came back for one of their job emails. Once for each message. */
export function notifyJobReply(input: { userId: string; messageId: string; outcome: ReplyOutcome; jobTitle: string; company: string; email: string; excerpt?: string }) {
    return attempt("job reply", async () => {
        const type = NotificationType.JOB_REPLY;
        const fields = { subject: headlineOf(input), detail: input.excerpt ? clip(input.excerpt, 200) : null };
        await deliver({ type, userId: input.userId, dedupeKey: `job-reply:${input.messageId}`, fields, text: () => renderNotification({ ...BLANK, type, ...fields }) });
    });
}

/** Tells someone a follow-up waits for them. While that is unread, the next one adds to it. */
export function notifyFollowUpReady(input: { userId: string; draftId: string; jobTitle: string; company: string }) {
    return attempt("follow-up", async () => {
        const type = NotificationType.JOB_FOLLOW_UP;
        const fields = { subject: jobName(input) };
        await deliver({
            type, userId: input.userId, dedupeKey: `job-follow-up:${input.draftId}`, mergeAll: true, fields,
            text: (count) => renderNotification({ ...BLANK, type, count, ...fields }),
        });
    });
}

/** A reminder of a quest says what is due that day, so an unread one from the day before is old news. */
const QUEST_NEWS_MS = 12 * 60 * 60_000;

/**
 * Reminds someone of their quests, on the devices they chose. `key` names the reminder ("quest:morning:2026-12-24"),
 * so it is never sent twice. Older ones are marked as read, or a few days away would fill the list with them.
 */
export function notifyQuests(input: { userId: string; key: string; title: string; body: string; href: string; devices: string[] | null }) {
    return attempt("quest", async () => {
        const type = NotificationType.QUEST_REMINDER;
        await prisma.notification.updateMany({
            where: { userId: input.userId, type, readAt: null, occurredAt: { lt: new Date(Date.now() - QUEST_NEWS_MS) } },
            data: { readAt: new Date() },
        });
        const fields = { subject: clip(input.title, 160), detail: clip(input.body, 300) || null };
        await deliver({
            type, userId: input.userId, dedupeKey: input.key, fields, devices: input.devices,
            // A push opens the very quest. The list has no room for its address, and opens the day.
            text: () => ({ ...renderNotification({ ...BLANK, type, ...fields }), href: input.href }),
        });
    });
}

/** What the notification says about a limit. Written once, when it happens, so it doesn't count down hours that are gone by the time it is read. */
export function limitDetail(hit: LimitHit) {
    if (hit.limit === 0) return "Running workflows is switched off for your account.";
    const word = hit.period === "day" ? "daily" : "monthly";
    const runs = `${hit.limit.toLocaleString("en")} ${hit.limit === 1 ? "run" : "runs"}`;
    return `Your ${word} limit of ${runs} is used up, so schedules and triggers are paused until ${describeReset(hit.period, hit.resetsAt)}.`;
}

/** Tells someone their schedules and triggers are paused by a limit. Once for each day or month. */
export function notifyLimitReached(input: { userId: string; hit: LimitHit }) {
    return attempt("limit", async () => {
        const detail = limitDetail(input.hit);
        await deliver({
            type: NotificationType.LIMIT_REACHED,
            userId: input.userId,
            dedupeKey: `limit:${input.hit.period}:${input.hit.resetsAt.toISOString()}`,
            fields: { detail },
            text: () => renderNotification({ ...BLANK, type: NotificationType.LIMIT_REACHED, detail }),
        });
    });
}
