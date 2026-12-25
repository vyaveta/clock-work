import "server-only";
import { WebPushError, sendNotification } from "web-push";
import prisma from "@/lib/db";
import { MAX_PUSH_DEVICES } from "../lib/constants";
import { clip } from "../lib/copy";
import { isPushEndpoint } from "../lib/endpoint";

/**
 * Web push: messages that reach a person's browser or phone even when Clock Work isn't open. Free (the
 * browsers' own push services carry them), and nothing is sent until the three VAPID settings exist.
 * See documentation/NOTIFICATIONS.md.
 */

export type PushMessage = {
    title: string;
    body?: string | null;
    /** A page in the app ("/executions/…") or an https address. Opened when the message is clicked. */
    url: string;
    /** A second message with the same tag replaces the first on the device, so it doesn't pile up. */
    tag: string;
};

export type StoredDevice = { endpoint: string; p256dh: string; auth: string };
export type PushResult = { devices: number; sent: number; removed: number };

type Vapid = { subject: string; publicKey: string; privateKey: string };

const BASE64URL = /^[A-Za-z0-9_-]+$/;
const hasBytes = (value: string, bytes: number) => BASE64URL.test(value) && Buffer.from(value, "base64url").length === bytes;

/**
 * The keys that tell push services who is sending: `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and
 * `VAPID_SUBJECT` (a mailto: or https address that can be reached if the push service has a problem). Made
 * with `npx web-push generate-vapid-keys`. Null until all three are there and look right.
 */
export function vapidDetails(): Vapid | null {
    const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
    const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
    const subject = process.env.VAPID_SUBJECT?.trim();
    if (!publicKey || !privateKey || !subject) return null;
    if (!/^(mailto:[^\s@]+@[^\s@]+|https:\/\/\S+)$/.test(subject)) return null;
    if (!hasBytes(publicKey, 65) || !hasBytes(privateKey, 32)) return null;
    return { subject, publicKey, privateKey };
}

export const isPushConfigured = () => vapidDetails() !== null;

/** The public half of the key, which the browser needs to subscribe. Null when push isn't set up. */
export const publicVapidKey = () => vapidDetails()?.publicKey ?? null;

/** Runs `work` on every item, at most `limit` at a time. */
async function inBatches<T>(items: readonly T[], limit: number, work: (item: T) => Promise<void>) {
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
        while (next < items.length) await work(items[next++]);
    }));
}

/** What a device is sent: short, and only what the message shows. */
const payloadOf = (message: PushMessage) => JSON.stringify({
    title: clip(message.title, 120) || "Clock Work",
    body: message.body ? clip(message.body, 240) : "",
    url: message.url,
    tag: message.tag,
});

/**
 * Sends one message to some devices. A device whose push service says it is gone (404 or 410: the browser
 * data was cleared, or the app was uninstalled) is forgotten. Any other failure is only logged, because it may
 * pass: the push service had a problem, or the message was refused for a moment.
 */
export async function sendPush(devices: readonly StoredDevice[], message: PushMessage): Promise<PushResult> {
    const vapid = vapidDetails();
    // The address was checked when it was saved; checking again keeps a row from an older version from being called.
    const reachable = devices.filter((device) => isPushEndpoint(device.endpoint));
    if (!vapid || !reachable.length) return { devices: devices.length, sent: 0, removed: 0 };

    const payload = payloadOf(message);
    const gone: string[] = [];
    let sent = 0;
    await inBatches(reachable, 8, async (device) => {
        try {
            await sendNotification(
                { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
                payload,
                { vapidDetails: vapid, TTL: 24 * 60 * 60, urgency: "normal", timeout: 8000 },
            );
            sent += 1;
        } catch (error) {
            if (error instanceof WebPushError && (error.statusCode === 404 || error.statusCode === 410)) {
                gone.push(device.endpoint);
            } else {
                // The address is a secret of the device's, so it is not written to the log.
                console.warn("Push: a device did not accept a message", error instanceof WebPushError ? error.statusCode : error instanceof Error ? error.name : "unknown error");
            }
        }
    });
    if (gone.length) await prisma.pushSubscription.deleteMany({ where: { endpoint: { in: gone } } });
    return { devices: devices.length, sent, removed: gone.length };
}

/** Sends a message to every device one person turned push on for, or only to those with an id in `only`. */
export async function sendPushToUser(userId: string, message: PushMessage, only?: string[] | null): Promise<PushResult> {
    if (!isPushConfigured()) return { devices: 0, sent: 0, removed: 0 };
    const devices = await prisma.pushSubscription.findMany({
        where: { userId, ...(only ? { id: { in: only } } : {}) },
        orderBy: { createdAt: "desc" },
        take: MAX_PUSH_DEVICES,
        select: { endpoint: true, p256dh: true, auth: true },
    });
    return sendPush(devices, message);
}
