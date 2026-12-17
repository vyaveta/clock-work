/**
 * Push notifications, in the browser. Nothing here runs until the person presses "Turn on" in Settings:
 * that press is what lets the browser ask for permission, and it is what registers the service worker
 * (public/sw.js). Turning it off, or signing out, removes both again. Browser code only.
 */

export const SERVICE_WORKER_URL = "/sw.js"

export type BrowserPush =
    /** `installFirst`: an iPhone or iPad, where push only works for a web app added to the Home Screen. */
    | { kind: "unsupported"; installFirst: boolean }
    | { kind: "ready"; permission: NotificationPermission; endpoint: string | null }

export type SubscriptionToSave = { endpoint: string; keys: { p256dh: string; auth: string } }

const canPush = () =>
    typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window

const onApple = () =>
    /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)

/** The key push services check, as the bytes `subscribe` wants. */
export function keyBytes(base64Url: string) {
    const padded = base64Url + "=".repeat((4 - (base64Url.length % 4)) % 4);
    const raw = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
    const bytes = new Uint8Array(raw.length);
    for (let index = 0; index < raw.length; index++) bytes[index] = raw.charCodeAt(index);
    return bytes;
}

function sameKey(subscription: PushSubscription, key: Uint8Array) {
    const current = subscription.options.applicationServerKey;
    if (!current) return false;
    const bytes = new Uint8Array(current);
    return bytes.length === key.length && bytes.every((byte, index) => byte === key[index]);
}

async function ownRegistration() {
    return navigator.serviceWorker.getRegistration("/");
}

/** What this browser says about push: whether it can, whether it was allowed, and the address it has if it was turned on. */
export async function readBrowserPush(): Promise<BrowserPush> {
    if (!canPush()) return { kind: "unsupported", installFirst: typeof window !== "undefined" && onApple() };
    const subscription = await (await ownRegistration())?.pushManager.getSubscription();
    return { kind: "ready", permission: Notification.permission, endpoint: subscription?.endpoint ?? null };
}

/** Why turning push on didn't work, in words for the person. */
export class PushUnavailable extends Error {}

/**
 * Asks for permission, registers the service worker and subscribes this browser, then hands the subscription to
 * `save` (which stores it under the signed-in account). Must be called from a click. If saving fails the browser
 * subscription is dropped again, so the browser and the server never disagree about it.
 */
export async function turnOnForThisDevice(publicKey: string, save: (subscription: SubscriptionToSave) => Promise<unknown>) {
    if (!canPush()) throw new PushUnavailable("This browser can't receive push notifications.");
    const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
    if (permission === "denied") throw new PushUnavailable("Notifications are blocked for this site. Allow them in your browser's site settings, then try again.");
    if (permission !== "granted") throw new PushUnavailable("Push wasn't turned on, because notifications weren't allowed.");

    const registration = await navigator.serviceWorker.register(SERVICE_WORKER_URL, { scope: "/", updateViaCache: "none" });
    await navigator.serviceWorker.ready;

    const key = keyBytes(publicKey);
    let subscription = await registration.pushManager.getSubscription();
    // A subscription made for another key (the server's keys were replaced) can't be used.
    if (subscription && !sameKey(subscription, key)) {
        await subscription.unsubscribe();
        subscription = null;
    }
    subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });

    const { endpoint, keys } = subscription.toJSON();
    if (!endpoint || !keys?.p256dh || !keys.auth) {
        await subscription.unsubscribe();
        throw new PushUnavailable("The browser didn't give a usable push address. Try again.");
    }
    try {
        await save({ endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } });
    } catch (error) {
        await subscription.unsubscribe().catch(() => false);
        throw error;
    }
    return endpoint;
}

/**
 * Stops push on this browser: the server forgets it first (so a failure leaves both as they were), then the
 * browser unsubscribes and the service worker, which exists only for push, is removed.
 */
export async function turnOffForThisDevice(forget: (endpoint: string) => Promise<unknown>) {
    if (!canPush()) return;
    const registration = await ownRegistration();
    const subscription = await registration?.pushManager.getSubscription();
    if (!registration || !subscription) return;
    await forget(subscription.endpoint);
    await subscription.unsubscribe();
    await registration.unregister();
}

/**
 * For signing out: a browser must not keep showing an account's notifications after it left. It never throws
 * and never waits long, because signing out matters more than this.
 */
export async function forgetThisDevice(forget: (endpoint: string) => Promise<unknown>, waitMs = 2500) {
    try {
        await Promise.race([
            turnOffForThisDevice(forget),
            new Promise<void>((resolve) => setTimeout(resolve, waitMs)),
        ]);
    } catch {
        // Nothing to do: the server drops the address by itself when the browser stops accepting messages.
    }
}
