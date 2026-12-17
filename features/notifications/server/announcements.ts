import "server-only";
import prisma from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma/client";
import { NotificationType } from "@/lib/generated/prisma/enums";
import { afterResponse } from "./after";
import { isPushConfigured, sendPush } from "./push";

/**
 * "What's new": messages from the admins to everyone. Sending one makes a notification for each person who
 * can use the app and hasn't switched "What's new" off, so it shows up in their notifications list and nowhere
 * else: nothing pops up. It can also go out as a push message to the devices of the people who allowed that.
 * Deleting it takes every copy back (the notifications cascade); push messages already delivered can't be recalled.
 */

/** Who it reaches: people whose account is set up and not banned, minus those who turned the type off. `push`: and left push on for it. */
const reachable = (push: boolean): Prisma.UserWhereInput => ({
    banned: false,
    accounts: { some: {} },
    notificationSettings: {
        none: {
            type: NotificationType.ANNOUNCEMENT,
            ...(push ? { OR: [{ inApp: false }, { push: false }] } : { inApp: false }),
        },
    },
});

/** How many rows one insert carries, so a long list of people never runs into the database's limit on values per statement. */
const CHUNK = 500;
/** How many devices are loaded and sent to at a time. */
const PUSH_CHUNK = 200;

/** What sending would reach right now, for the admin to see before they send. */
export async function announcementAudience() {
    const [people, devices] = await Promise.all([
        prisma.user.count({ where: reachable(false) }),
        prisma.pushSubscription.count({ where: { user: reachable(true) } }),
    ]);
    return { people, devices, pushReady: isPushConfigured() };
}

export async function publishAnnouncement(input: { title: string; body: string; href: string | null; push: boolean; adminId: string }) {
    // Asking for push when it isn't set up still sends the announcement; the answer says the push was left out.
    const push = input.push && isPushConfigured();
    const announcement = await prisma.announcement.create({
        data: { title: input.title, body: input.body, href: input.href, push, createdById: input.adminId },
        select: { id: true },
    });

    const now = new Date();
    const key = `announcement:${announcement.id}`;
    const people = await prisma.user.findMany({ where: reachable(false), select: { id: true } });
    let recipients = 0;
    for (let start = 0; start < people.length; start += CHUNK) {
        const made = await prisma.notification.createMany({
            data: people.slice(start, start + CHUNK).map((person) => ({
                userId: person.id,
                type: NotificationType.ANNOUNCEMENT,
                announcementId: announcement.id,
                dedupeKey: key,
                lastEventKey: key,
                occurredAt: now,
            })),
            skipDuplicates: true,
        });
        recipients += made.count;
    }
    await prisma.announcement.update({ where: { id: announcement.id }, data: { recipients } });

    if (push) {
        await afterResponse(() => pushAnnouncement(announcement.id, {
            title: input.title,
            body: input.body,
            url: input.href ?? "/notifications",
        }));
    }
    return { id: announcement.id, recipients, pushRequested: input.push, pushSent: push };
}

/** Sends the push for one announcement to every device that may get it, and records how many accepted. */
async function pushAnnouncement(id: string, message: { title: string; body: string; url: string }) {
    let pushed = 0;
    let cursor: string | undefined;
    for (;;) {
        const devices = await prisma.pushSubscription.findMany({
            where: { user: reachable(true) },
            orderBy: { id: "asc" },
            take: PUSH_CHUNK,
            ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
            select: { id: true, endpoint: true, p256dh: true, auth: true },
        });
        if (!devices.length) break;
        pushed += (await sendPush(devices, { ...message, tag: `announcement:${id}` })).sent;
        cursor = devices[devices.length - 1].id;
        if (devices.length < PUSH_CHUNK) break;
    }
    await prisma.announcement.update({ where: { id }, data: { pushed } });
}

/** What was sent, newest first, with how many people have opened it. */
export async function listAnnouncements() {
    const rows = await prisma.announcement.findMany({
        orderBy: { createdAt: "desc" },
        take: 50,
        select: {
            id: true, title: true, body: true, href: true, push: true, recipients: true, pushed: true, createdAt: true,
            createdBy: { select: { name: true } },
        },
    });
    const read = rows.length
        ? await prisma.notification.groupBy({
            by: ["announcementId"],
            where: { announcementId: { in: rows.map((row) => row.id) }, readAt: { not: null } },
            _count: { _all: true },
        })
        : [];
    const readBy = new Map(read.map((row) => [row.announcementId, row._count._all]));
    return rows.map(({ createdBy, ...row }) => ({ ...row, sentBy: createdBy?.name ?? null, read: readBy.get(row.id) ?? 0 }));
}

/** Deletes an announcement and everyone's copy of it. False when there is no such announcement. */
export async function deleteAnnouncement(id: string) {
    const removed = await prisma.announcement.deleteMany({ where: { id } });
    return removed.count > 0;
}
