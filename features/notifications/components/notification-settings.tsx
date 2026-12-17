"use client"

import { BellOffIcon, BellRingIcon, Loader2Icon, SendIcon } from "lucide-react"
import { ErrorState } from "@/components/error/error-state"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import type { NotificationType } from "@/lib/generated/prisma/enums"
import { Section, Setting } from "@/features/settings/components/section"
import { useNotificationSettings, useSetNotificationSetting } from "../hooks/use-notifications"
import { usePushDevice, type PushDeviceState } from "../hooks/use-push-device"
import { NOTIFICATION_GROUPS, NOTIFICATION_TYPES, type Channels } from "../lib/types"

/**
 * What the person wants to be told about, and where. Saved to their account (unlike the rest of Settings,
 * which stays in the browser), so it follows them to every device.
 */
export function NotificationSettings() {
    const settings = useNotificationSettings()
    const save = useSetNotificationSetting()

    return (
        <Section
            id="notifications"
            title="Notifications"
            description="Choose what you are told about and where. Saved to your account, so it follows you to every browser."
        >
            <PushDevice />
            {settings.isPending ? (
                <div className="space-y-4 px-5 py-4" aria-busy="true" aria-label="Loading your notification settings">
                    {[0, 1, 2].map((row) => <Skeleton key={row} className="h-10 w-full" />)}
                </div>
            ) : settings.isError ? (
                <ErrorState
                    compact
                    error={settings.error}
                    title="Your notification settings couldn't load"
                    onRetry={() => void settings.refetch()}
                    className="m-5 w-auto"
                />
            ) : (
                NOTIFICATION_GROUPS.map((group) => (
                    <div key={group.id}>
                        <div className="flex items-center justify-between gap-4 bg-muted/40 px-5 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                            <span>{group.label}</span>
                            <span className="hidden gap-5 sm:flex" aria-hidden>
                                <span className="w-17 text-center">In the app</span>
                                <span className="w-12 text-center">Push</span>
                            </span>
                        </div>
                        <div className="divide-y">
                            {group.types.map((type) => (
                                <TypeRow
                                    key={type}
                                    type={type}
                                    channels={settings.data[type]}
                                    onChange={(next) => save.mutate({ type, ...next })}
                                />
                            ))}
                        </div>
                    </div>
                ))
            )}
        </Section>
    )
}

function TypeRow({ type, channels, onChange }: { type: NotificationType; channels: Channels; onChange: (channels: Channels) => void }) {
    const entry = NOTIFICATION_TYPES[type]
    const appId = `notify-${type}-app`
    const pushId = `notify-${type}-push`
    return (
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4">
            <div className="min-w-0 flex-1 basis-60">
                <p className="text-sm font-medium">{entry.label}</p>
                <p className="mt-0.5 text-sm text-muted-foreground">{entry.description}</p>
            </div>
            {/* On a phone each switch carries its own label; from `sm` up the column headings above say it. */}
            <div className="flex shrink-0 items-center gap-5">
                <div className="flex items-center justify-center gap-2 sm:w-17">
                    <Switch id={appId} checked={channels.inApp} onCheckedChange={(inApp) => onChange({ inApp, push: channels.push && inApp })} />
                    <Label htmlFor={appId} className="text-sm whitespace-nowrap sm:sr-only">In the app<span className="sr-only">: {entry.label}</span></Label>
                </div>
                <div className="flex items-center justify-center gap-2 sm:w-12">
                    <Switch
                        id={pushId}
                        checked={channels.push}
                        // A push is the same notification sent to your devices as well, so it needs the list.
                        disabled={!channels.inApp}
                        onCheckedChange={(push) => onChange({ inApp: channels.inApp, push })}
                    />
                    <Label htmlFor={pushId} className="text-sm whitespace-nowrap sm:sr-only">Push<span className="sr-only">: {entry.label}</span></Label>
                </div>
            </div>
        </div>
    )
}

/* ---------- Push on this device ---------- */

function describe(state: PushDeviceState, devices: number) {
    switch (state.kind) {
        case "checking":
            return "Checking this browser…"
        case "server-off":
            return "Push isn't set up on this server, so notifications only appear in Clock Work. Your push choices below are kept for when it is."
        case "unsupported":
            return state.installFirst
                ? "On an iPhone or iPad, push works once Clock Work is on your Home Screen: tap Share, then Add to Home Screen, and open it from there."
                : "This browser can't receive push notifications."
        case "blocked":
            return "Notifications are blocked for this site. Allow them in your browser's site settings, then come back to this page."
        case "off":
            return "Get what you choose below as messages on this device, even when Clock Work isn't open. Your browser asks for permission first."
        case "on":
            return devices > 1
                ? `Push is on for this device and ${devices - 1} other${devices === 2 ? "" : "s"}. What you choose below arrives even when Clock Work isn't open.`
                : "Push is on for this device. What you choose below arrives even when Clock Work isn't open."
    }
}

function PushDevice() {
    const { state, busy, devices, turnOn, turnOff, sendTest } = usePushDevice()
    return (
        <Setting label="Push on this device" description={describe(state, devices)}>
            {state.kind === "off" && (
                <Button onClick={turnOn} disabled={busy !== null}>
                    {busy === "on" ? <Loader2Icon className="animate-spin" /> : <BellRingIcon />}
                    Turn on
                </Button>
            )}
            {state.kind === "on" && (
                <div className="flex flex-wrap gap-2">
                    <Button variant="outline" onClick={sendTest} disabled={busy !== null}>
                        {busy === "test" ? <Loader2Icon className="animate-spin" /> : <SendIcon />}
                        Send a test
                    </Button>
                    <Button variant="outline" onClick={turnOff} disabled={busy !== null}>
                        {busy === "off" ? <Loader2Icon className="animate-spin" /> : <BellOffIcon />}
                        Turn off
                    </Button>
                </div>
            )}
        </Setting>
    )
}
