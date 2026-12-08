"use client"

import { useCallback, useEffect, useState, useSyncExternalStore } from "react"
import { useRouter } from "next/navigation"
import { CheckIcon, CopyIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

// Fixed format for the first render, so the server and browser render the same text.
const fallbackFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" })

/** Current time, rounded to the interval; null while rendering on the server and during hydration. */
export function useNow(intervalMs: number) {
    const subscribe = useCallback((notify: () => void) => {
        const timer = setInterval(notify, intervalMs)
        return () => clearInterval(timer)
    }, [intervalMs])
    return useSyncExternalStore(subscribe, () => Math.floor(Date.now() / intervalMs) * intervalMs, () => null)
}

const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" })

/** "just now", "5 min ago", "yesterday"; the full local date shows on hover. */
export function RelativeTime({ date, className }: { date: Date | string; className?: string }) {
    const now = useNow(30_000)
    const time = new Date(date)
    if (now === null) return <span className={className}>{fallbackFormat.format(time)}</span>

    const seconds = Math.round((time.getTime() - now) / 1000)
    const abs = Math.abs(seconds)
    const text = abs < 45 ? "just now"
        : abs < 3600 ? relative.format(Math.round(seconds / 60), "minute")
            : abs < 86_400 ? relative.format(Math.round(seconds / 3600), "hour")
                : abs < 7 * 86_400 ? relative.format(Math.round(seconds / 86_400), "day")
                    : time.toLocaleDateString(undefined, { day: "numeric", month: "short", year: time.getFullYear() === new Date(now).getFullYear() ? undefined : "numeric" })
    return <time dateTime={time.toISOString()} title={time.toLocaleString()} className={className}>{text}</time>
}

/** Full date and time in the user's own time zone. */
export function LocalDateTime({ date, className }: { date: Date | string; className?: string }) {
    const now = useNow(60_000)
    const time = new Date(date)
    return (
        <time dateTime={time.toISOString()} className={className}>
            {now === null ? fallbackFormat.format(time) : time.toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" })}
        </time>
    )
}

/** Re-renders the page every few seconds while something is still running. */
export function AutoRefresh({ active, intervalMs = 3000 }: { active: boolean; intervalMs?: number }) {
    const router = useRouter()
    useEffect(() => {
        if (!active) return
        const timer = setInterval(() => router.refresh(), intervalMs)
        return () => clearInterval(timer)
    }, [active, intervalMs, router])
    return null
}

export function CopyButton({ value, label = "Copy", className }: { value: string; label?: string; className?: string }) {
    const [copied, setCopied] = useState(false)
    return (
        <Button
            type="button"
            variant="ghost"
            size="xs"
            className={cn("text-muted-foreground", className)}
            onClick={async () => {
                await navigator.clipboard.writeText(value)
                setCopied(true)
                setTimeout(() => setCopied(false), 1500)
            }}
        >
            {copied ? <CheckIcon className="size-3.5" /> : <CopyIcon className="size-3.5" />}
            {copied ? "Copied" : label}
        </Button>
    )
}
