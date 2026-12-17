import { useCallback, useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useTRPC } from "@/trpc/client";
import { readBrowserPush, turnOffForThisDevice, turnOnForThisDevice, type BrowserPush } from "../lib/push-client";

/** What Settings shows about push on this device. */
export type PushDeviceState =
    | { kind: "checking" }
    /** The server has no push keys, so nothing can be sent to anyone. */
    | { kind: "server-off" }
    | { kind: "unsupported"; installFirst: boolean }
    | { kind: "blocked" }
    | { kind: "off" }
    | { kind: "on" };

/** What this browser can do about push right now. A browser that can't even say counts as one that can't do it. */
const lookAtBrowser = () => readBrowserPush().catch((): BrowserPush => ({ kind: "unsupported", installFirst: false }));

/**
 * Push on this browser: what state it is in, and turning it on and off. The browser's own answer (can it, was
 * it allowed, does it have an address) is read here; the server's answer (is push set up, which addresses
 * belong to this account) comes from `pushStatus`. This device counts as on only when both agree.
 */
export function usePushDevice() {
    const trpc = useTRPC();
    const queryClient = useQueryClient();
    const status = useQuery(trpc.notifications.pushStatus.queryOptions());
    const [browser, setBrowser] = useState<BrowserPush | null>(null);
    const [busy, setBusy] = useState<"on" | "off" | "test" | null>(null);

    const read = useCallback(async () => {
        setBrowser(await lookAtBrowser());
    }, []);
    useEffect(() => {
        let active = true;
        const look = () => {
            void lookAtBrowser().then((found) => {
                if (active) setBrowser(found);
            });
        };
        look();
        // Permission is changed in the browser's own settings, so look again when the person comes back to the tab.
        window.addEventListener("focus", look);
        return () => {
            active = false;
            window.removeEventListener("focus", look);
        };
    }, []);

    const refreshStatus = () => queryClient.invalidateQueries(trpc.notifications.pushStatus.pathFilter());
    const subscribe = useMutation(trpc.notifications.subscribe.mutationOptions());
    const unsubscribe = useMutation(trpc.notifications.unsubscribe.mutationOptions());
    const test = useMutation(trpc.notifications.sendTest.mutationOptions());

    let state: PushDeviceState = { kind: "checking" };
    if (status.data && browser) {
        if (!status.data.configured) state = { kind: "server-off" };
        else if (browser.kind === "unsupported") state = { kind: "unsupported", installFirst: browser.installFirst };
        else if (browser.permission === "denied") state = { kind: "blocked" };
        else if (browser.endpoint && status.data.endpoints.includes(browser.endpoint)) state = { kind: "on" };
        else state = { kind: "off" };
    }

    /** Must be called from a click: browsers only show the permission question for one. */
    const turnOn = async () => {
        const publicKey = status.data?.publicKey;
        if (!publicKey || busy) return;
        setBusy("on");
        try {
            await turnOnForThisDevice(publicKey, (subscription) => subscribe.mutateAsync(subscription));
            toast.success("Push notifications are on for this device");
        } catch (error) {
            toast.error("Could not turn on push notifications", { description: error instanceof Error ? error.message : undefined });
        } finally {
            await Promise.all([read(), refreshStatus()]);
            setBusy(null);
        }
    };

    const turnOff = async () => {
        if (busy) return;
        setBusy("off");
        try {
            await turnOffForThisDevice((endpoint) => unsubscribe.mutateAsync({ endpoint }));
            toast.success("Push notifications are off for this device");
        } catch (error) {
            toast.error("Could not turn off push notifications", { description: error instanceof Error ? error.message : undefined });
        } finally {
            await Promise.all([read(), refreshStatus()]);
            setBusy(null);
        }
    };

    const sendTest = async () => {
        if (busy) return;
        setBusy("test");
        try {
            const result = await test.mutateAsync();
            toast.success(result.sent ? "Sent. It should appear in a moment." : "The test was sent, but no device accepted it", {
                description: result.sent ? undefined : "Try turning push off and on again for this device.",
            });
        } catch (error) {
            toast.error("Could not send a test", { description: error instanceof Error ? error.message : undefined });
        } finally {
            setBusy(null);
        }
    };

    return { state, busy, devices: status.data?.endpoints.length ?? 0, turnOn, turnOff, sendTest };
}
