import { TRPCError } from "@trpc/server";
import z from "zod";
import prisma from "@/lib/db";
import { NotificationType } from "@/lib/generated/prisma/enums";
import { AUTHOR_SELECT, author } from "@/features/explore/server/public-data";
import { createTRPCRouter, fieldError, pageProcedure, protectedProcedure } from "@/trpc/init";
import { MAX_PUSH_DEVICES, NOTIFICATIONS_MAX, NOTIFICATIONS_PAGE } from "../lib/constants";
import { renderNotification } from "../lib/copy";
import { MAX_ENDPOINT_LENGTH, isPushEndpoint, isSubscriptionKey } from "../lib/endpoint";
import { cleanLink } from "../lib/link";
import { normalizeChannels, settingsFrom } from "../lib/types";
import { linkToSession } from "./devices";
import { isPushConfigured, publicVapidKey, sendPushToUser } from "./push";

/**
 * A person's own notifications and settings. Every query and change here is limited to the signed-in
 * account's rows: an id that belongs to someone else matches nothing.
 */

const id = z.string().min(1).max(100);

/** One test push per person every few seconds, so the button can't be used to flood a device. */
const TEST_GAP_MS = 5_000;
const lastTest = new Map<string, number>();

export const notificationsRouter = createTRPCRouter({
    list: pageProcedure("/notifications")
        .input(z.object({
            filter: z.enum(["all", "unread"]).default("all"),
            limit: z.number().int().min(1).max(NOTIFICATIONS_MAX).default(NOTIFICATIONS_PAGE),
        }))
        .query(async ({ ctx, input }) => {
            const userId = ctx.auth.user.id;
            const [rows, unread] = await Promise.all([
                prisma.notification.findMany({
                    where: { userId, ...(input.filter === "unread" ? { readAt: null } : {}) },
                    orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
                    take: input.limit + 1,
                    select: {
                        id: true, type: true, count: true, subject: true, detail: true, executionId: true, occurredAt: true, readAt: true,
                        actor: { select: { ...AUTHOR_SELECT, banned: true } },
                        workflow: { select: { publicId: true } },
                        announcement: { select: { title: true, body: true, href: true } },
                    },
                }),
                prisma.notification.count({ where: { userId, readAt: null } }),
            ]);

            const items = rows.slice(0, input.limit).map((row) => {
                // Someone with a private profile, or a banned account, is "Someone": no name, no photo, no link to them.
                const actor = row.actor && !row.actor.banned ? author(row.actor, userId) : null;
                const link = row.announcement?.href ? cleanLink(row.announcement.href) : null;
                const text = renderNotification({
                    type: row.type,
                    count: row.count,
                    subject: row.subject,
                    detail: row.detail,
                    executionId: row.executionId,
                    actor: actor ? { id: actor.id, name: actor.name } : null,
                    publicId: row.workflow?.publicId ?? null,
                    announcement: row.announcement
                        ? { ...row.announcement, href: link && "href" in link ? link.href : null }
                        : null,
                });
                return {
                    id: row.id,
                    type: row.type,
                    ...text,
                    count: row.count,
                    occurredAt: row.occurredAt,
                    read: row.readAt !== null,
                    actor: actor ? { id: actor.id, name: actor.name, image: actor.image } : null,
                };
            });
            return { items, hasMore: rows.length > input.limit, unread };
        }),

    /** How many are unread, for the badge on the bell and in the sidebar. */
    unreadCount: protectedProcedure.query(({ ctx }) =>
        prisma.notification.count({ where: { userId: ctx.auth.user.id, readAt: null } })),

    markRead: pageProcedure("/notifications")
        .input(z.object({ ids: z.array(id).min(1).max(100) }))
        .mutation(async ({ ctx, input }) => {
            // A read notification is closed: the next run of its workflow starts a new one instead of joining it.
            const done = await prisma.notification.updateMany({
                where: { userId: ctx.auth.user.id, id: { in: input.ids }, readAt: null },
                data: { readAt: new Date(), mergeKey: null },
            });
            return { updated: done.count };
        }),

    markAllRead: pageProcedure("/notifications").mutation(async ({ ctx }) => {
        const done = await prisma.notification.updateMany({
            where: { userId: ctx.auth.user.id, readAt: null },
            data: { readAt: new Date(), mergeKey: null },
        });
        return { updated: done.count };
    }),

    dismiss: pageProcedure("/notifications")
        .input(z.object({ id }))
        .mutation(async ({ ctx, input }) => {
            await prisma.notification.deleteMany({ where: { id: input.id, userId: ctx.auth.user.id } });
            return { id: input.id };
        }),

    /** Where the person wants to hear about each type, with the defaults filled in. */
    settings: protectedProcedure.query(async ({ ctx }) => {
        const rows = await prisma.notificationPreference.findMany({
            where: { userId: ctx.auth.user.id },
            select: { type: true, inApp: true, push: true },
        });
        return settingsFrom(rows);
    }),

    setSetting: protectedProcedure
        .input(z.object({ type: z.enum(NotificationType), inApp: z.boolean(), push: z.boolean() }))
        .mutation(async ({ ctx, input }) => {
            const userId = ctx.auth.user.id;
            const channels = normalizeChannels(input);
            await prisma.notificationPreference.upsert({
                where: { userId_type: { userId, type: input.type } },
                create: { userId, type: input.type, ...channels },
                update: channels,
            });
            return { type: input.type, ...channels };
        }),

    /**
     * Whether push is set up on this server, the key a browser needs to subscribe, and the addresses of this
     * account's own devices (so a browser can tell whether it is one of them; they are shown to nobody else).
     */
    pushStatus: protectedProcedure.query(async ({ ctx }) => {
        const devices = await prisma.pushSubscription.findMany({
            where: { userId: ctx.auth.user.id },
            orderBy: { createdAt: "desc" },
            take: MAX_PUSH_DEVICES,
            select: { endpoint: true },
        });
        return { configured: isPushConfigured(), publicKey: publicVapidKey(), endpoints: devices.map((device) => device.endpoint) };
    }),

    /** Saves this browser's push address under the signed-in account, replacing the account it was under before. */
    subscribe: protectedProcedure
        .input(z.object({
            endpoint: z.string().max(MAX_ENDPOINT_LENGTH + 1),
            keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }),
            userAgent: z.string().max(300).optional(),
        }))
        .mutation(async ({ ctx, input }) => {
            const userId = ctx.auth.user.id;
            if (!isPushConfigured()) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Push notifications aren't set up on this server yet." });
            if (!isPushEndpoint(input.endpoint)) {
                throw fieldError("endpoint", "This browser's push service isn't supported, so push can't be turned on here.");
            }
            if (!isSubscriptionKey(input.keys.p256dh, { min: 80, max: 100 }) || !isSubscriptionKey(input.keys.auth, { min: 16, max: 32 })) {
                throw fieldError("keys", "The browser sent a push subscription that can't be used. Try turning it on again.");
            }

            const device = { userId, p256dh: input.keys.p256dh, auth: input.keys.auth, userAgent: input.userAgent?.trim() || ctx.auth.session.userAgent || null, createdAt: new Date() };
            await prisma.pushSubscription.upsert({
                where: { endpoint: input.endpoint },
                create: { endpoint: input.endpoint, ...device },
                update: device,
                select: { id: true },
            });
            await linkToSession(userId, input.endpoint, ctx.auth.session);

            // One account keeps up to MAX_PUSH_DEVICES devices; turning on one more replaces the one used least recently.
            const extra = await prisma.pushSubscription.findMany({
                where: { userId },
                orderBy: { createdAt: "desc" },
                skip: MAX_PUSH_DEVICES,
                select: { id: true },
            });
            if (extra.length) await prisma.pushSubscription.deleteMany({ where: { id: { in: extra.map((row) => row.id) } } });
            return { devices: await prisma.pushSubscription.count({ where: { userId } }) };
        }),

    unsubscribe: protectedProcedure
        .input(z.object({ endpoint: z.string().min(1).max(MAX_ENDPOINT_LENGTH + 1) }))
        .mutation(async ({ ctx, input }) => {
            await prisma.pushSubscription.deleteMany({ where: { endpoint: input.endpoint, userId: ctx.auth.user.id } });
            return { devices: await prisma.pushSubscription.count({ where: { userId: ctx.auth.user.id } }) };
        }),

    /** Sends a push message to this account's own devices, to check that it works. */
    sendTest: protectedProcedure.mutation(async ({ ctx }) => {
        const userId = ctx.auth.user.id;
        if (!isPushConfigured()) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Push notifications aren't set up on this server yet." });
        const now = Date.now();
        if (now - (lastTest.get(userId) ?? 0) < TEST_GAP_MS) {
            throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Wait a few seconds before sending another test." });
        }
        lastTest.set(userId, now);
        const result = await sendPushToUser(userId, {
            title: "Push notifications are on",
            body: "This is a test from Clock Work.",
            url: "/settings/notifications",
            tag: "push-test",
        });
        if (!result.devices) throw new TRPCError({ code: "BAD_REQUEST", message: "Push isn't turned on for any of your devices yet." });
        return { devices: result.devices, sent: result.sent };
    }),
});
