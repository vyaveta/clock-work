"use client"

import { useState, useSyncExternalStore } from "react"
import { useRouter } from "next/navigation"
import { ShieldCheck, Square } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { SEND_LIMITS, TYPICAL_GAP_MINUTES } from "@/features/campaigns/send-limits"
import { countSince, formatSentToday, sentTodayNoun, startOfLocalDay } from "@/features/campaigns/sent-today"
import type { SendStatus } from "@/features/campaigns/server/send-guard"

/** The browser's own clock, ticking once a minute so the count starts again at midnight without a reload. */
const subscribeToClock = (onTick: () => void) => {
  const timer = setInterval(onTick, 60_000)
  return () => clearInterval(timer)
}

/**
 * How many of these emails went out since the person's own midnight. The server cannot say: it does not know their
 * time zone. Until the page is in the browser there is no count (null), so what the server wrote and what the
 * browser first draws are the same.
 */
function useSentToday(sentTimes: number[]) {
  return useSyncExternalStore(
    subscribeToClock,
    () => countSince(sentTimes, startOfLocalDay(Date.now())),
    () => null,
  )
}

/** How many job emails went out today, what is still waiting to go out, and a way to stop it. */
export function SendingStatus({ status }: { status: SendStatus }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const sentToday = useSentToday(status.sentTimes)

  const stop = async () => {
    setBusy(true)
    try {
      const response = await fetch("/api/campaign/outreach/cancel", { method: "POST" })
      const result = await response.json() as { stopped?: number; drafts?: number; error?: string }
      if (!response.ok) throw new Error(result.error || "Could not stop the emails.")
      toast.success(`Stopped ${result.stopped} email${result.stopped === 1 ? "" : "s"}.${result.drafts ? ` ${result.drafts} written one${result.drafts === 1 ? " is" : "s are"} back in your drafts.` : ""}`)
      router.refresh()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not stop the emails.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card px-4 py-3">
      <ShieldCheck className="size-5 shrink-0 text-primary" />
      <div className="min-w-48 flex-1">
        <p className="text-sm font-medium">
          <span className="tabular-nums">{formatSentToday(sentToday)}</span> {sentTodayNoun(sentToday)} sent today
        </p>
        <p className="text-xs text-muted-foreground">
          {status.waiting
            ? `${status.waiting} waiting to go out, one at a time. The last one is due in about ${status.minutes} min.`
            : `Spam protection: at most ${SEND_LIMITS.perCompany} per company in ${SEND_LIMITS.companyDays} days, never the same address twice, about ${TYPICAL_GAP_MINUTES} minutes apart.`}
        </p>
      </div>
      {status.waiting > 0 && (
        <Button size="sm" variant="outline" disabled={busy} onClick={() => void stop()}>
          <Square className="size-4" />{busy ? "Stopping…" : "Stop sending"}
        </Button>
      )}
    </div>
  )
}
