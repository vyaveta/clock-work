"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { ShieldCheck, Square } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { SEND_LIMITS, TYPICAL_GAP_MINUTES } from "@/features/campaigns/send-limits"
import type { SendBudget } from "@/features/campaigns/server/send-guard"

/** How much of the daily allowance is used, what is still waiting to go out, and a way to stop it. */
export function SendingStatus({ budget }: { budget: SendBudget }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)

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
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">
          {budget.sent} of {SEND_LIMITS.perDay} job emails sent in the last 24 hours
        </p>
        <p className="text-xs text-muted-foreground">
          {budget.waiting
            ? `${budget.waiting} waiting to go out, one at a time. The last one is due in about ${budget.minutes} min.`
            : `Spam protection: at most ${SEND_LIMITS.perCompany} per company in ${SEND_LIMITS.companyDays} days, never the same address twice, about ${TYPICAL_GAP_MINUTES} minutes apart.`}
        </p>
      </div>
      {budget.waiting > 0 && (
        <Button size="sm" variant="outline" disabled={busy} onClick={() => void stop()}>
          <Square className="size-4" />{busy ? "Stopping…" : "Stop sending"}
        </Button>
      )}
    </div>
  )
}
