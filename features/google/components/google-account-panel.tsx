"use client"

import { useEffect, useEffectEvent, useState } from "react"
import Image from "next/image"
import { AlertTriangleIcon, CheckCircle2Icon, Loader2Icon, RefreshCwIcon } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { getGoogleAccess, type GoogleAccess } from "../actions"
import { connectGoogleInPopup } from "../popup"
import { CALENDAR_LIST_SCOPE, CALENDAR_SCOPE, DRIVE_SCOPE, GMAIL_READ_SCOPE } from "@/features/executions/components/google-sheets/scope"

/** What each feature can do once allowed, and the permissions to ask for on top of the usual ones. */
const NEEDS = {
    sheets: { can: "Can read and write your spreadsheets", missing: "use your spreadsheets", scopes: [] as string[] },
    gmail: { can: "Can send email from your Gmail", missing: "send email from your Gmail", scopes: [] as string[] },
    gmailRead: { can: "Can read incoming mail to start this workflow", missing: "read your incoming mail", scopes: [GMAIL_READ_SCOPE] },
    drive: { can: "Can find, read and save files in your Drive", missing: "use your Drive", scopes: [DRIVE_SCOPE] },
    calendar: { can: "Can see and change events on your calendars", missing: "use your calendar", scopes: [CALENDAR_SCOPE, CALENDAR_LIST_SCOPE] },
} as const

/**
 * The Google connection a node relies on, with a button that connects or fixes it
 * in a popup. Checks again each time it is shown.
 */
export function GoogleAccountPanel({ need, onAccess, className }: {
    need: keyof typeof NEEDS
    onAccess?: (access: GoogleAccess) => void
    className?: string
}) {
    const [access, setAccess] = useState<GoogleAccess | null>(null)
    const [connecting, setConnecting] = useState(false)
    const [version, setVersion] = useState(0)
    const reported = useEffectEvent((value: GoogleAccess) => onAccess?.(value))

    useEffect(() => {
        let live = true
        getGoogleAccess()
            .then((value) => {
                if (!live) return
                setAccess(value)
                reported(value)
            })
            .catch(() => live && setAccess({ signedIn: true, linked: false, email: null, sheets: false, gmail: false, gmailRead: false, drive: false, calendar: false, offline: false }))
        return () => { live = false }
    }, [version])

    const connect = async () => {
        setConnecting(true)
        const result = await connectGoogleInPopup(NEEDS[need].scopes).catch(() => ({ ok: false, error: "Could not open Google." }))
        setConnecting(false)
        if (result.error) toast.error("Google was not connected", { description: result.error.replaceAll("_", " ") })
        setVersion((current) => current + 1)
    }

    const allowed = !!access?.[need]
    const state = !access ? "checking" : !access.signedIn ? "signed-out" : allowed ? "ok" : access.linked ? "missing" : "none"

    return (
        <section className={cn("flex flex-wrap items-center gap-3 rounded-xl border bg-card px-4 py-3", state === "missing" && "border-amber-500/40", className)}>
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border bg-background">
                <Image src="/logos/google.svg" alt="" width={18} height={18} className="size-4.5" />
            </span>
            {/* On a phone there is no room for the button next to it. */}
            <div className="min-w-0 flex-1 basis-36">
                <p className="flex items-center gap-1.5 text-sm font-medium">
                    {state === "ok" && <CheckCircle2Icon className="size-3.5 shrink-0 text-primary" />}
                    {state === "missing" && <AlertTriangleIcon className="size-3.5 shrink-0 text-amber-600" />}
                    <span className="min-w-0 break-words">
                        {state === "checking" ? "Google account"
                            : state === "ok" ? (access?.email ? `Connected as ${access.email}` : "Google connected")
                                : state === "missing" ? "Google needs one more permission"
                                    : state === "signed-out" ? "Sign in again"
                                        : "Google not connected"}
                    </span>
                </p>
                <p className="text-xs break-words text-muted-foreground">
                    {state === "checking" ? "Checking your connection…"
                        : state === "ok" ? NEEDS[need].can
                            : state === "missing" ? `Connected${access?.email ? ` as ${access.email}` : ""}, but not allowed to ${NEEDS[need].missing}. Tick every box Google shows.`
                                : state === "signed-out" ? "Your session ended."
                                    : `Connect the Google account to ${NEEDS[need].missing}.`}
                </p>
            </div>
            {state === "checking" ? (
                <Loader2Icon className="size-4 shrink-0 animate-spin text-muted-foreground" />
            ) : state === "ok" ? (
                <Button type="button" variant="ghost" size="sm" className="shrink-0 text-muted-foreground" onClick={connect} disabled={connecting} title="Connect again, or switch Google account">
                    {connecting ? <Loader2Icon className="size-3.5 animate-spin" /> : <RefreshCwIcon className="size-3.5" />}Reconnect
                </Button>
            ) : state !== "signed-out" && (
                <Button type="button" size="sm" className="shrink-0" onClick={connect} disabled={connecting}>
                    {connecting ? <><Loader2Icon className="size-3.5 animate-spin" />Waiting for Google…</> : state === "missing" ? "Grant access" : "Connect Google"}
                </Button>
            )}
        </section>
    )
}
