"use client"

import { useEffect, useState } from "react"
import { Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { CLEANUP, jobCount, parseCleanupDays } from "@/features/campaigns/job-cleanup"
import { cn } from "@/lib/utils"
import { countOldJobs, deleteOldJobs, type DeleteResult } from "./jobs-api"

/** Delete the jobs found more than so many days ago. */
export function CleanupDialog({ open, onOpenChange, onDeleted }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onDeleted: (result: DeleteResult) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {/* Its own component, so the choices start again each time the dialog opens. */}
        <CleanupForm onClose={() => onOpenChange(false)} onDeleted={onDeleted} />
      </DialogContent>
    </Dialog>
  )
}

type Counted = { key: string; count: number; busy: number } | { key: string; error: string }

function CleanupForm({ onClose, onDeleted }: { onClose: () => void; onDeleted: (result: DeleteResult) => void }) {
  const [days, setDays] = useState(String(CLEANUP.defaultDays))
  const [keepEmailed, setKeepEmailed] = useState(true)
  const [counted, setCounted] = useState<Counted | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [failure, setFailure] = useState("")
  const parsed = parseCleanupDays(days)

  // How many jobs this would delete, asked of the server so it also counts jobs past the 1,000 the list shows.
  const key = parsed === null ? null : `${parsed}:${keepEmailed}`
  useEffect(() => {
    if (parsed === null || key === null) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      countOldJobs(parsed, keepEmailed, controller.signal)
        .then((result) => setCounted({ key, ...result }))
        .catch((error: unknown) => {
          if (controller.signal.aborted) return
          setCounted({ key, error: error instanceof Error ? error.message : "Could not count the jobs." })
        })
    }, 300)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [parsed, keepEmailed, key])

  // An answer for an earlier choice is not shown: until the new one arrives it says "Counting…".
  const answer = counted && counted.key === key ? counted : null
  const count = answer && "count" in answer ? answer.count : null
  const canDelete = !deleting && count !== null && count > 0

  const remove = async () => {
    if (parsed === null) return
    setDeleting(true)
    setFailure("")
    try {
      onDeleted(await deleteOldJobs(parsed, keepEmailed))
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "Could not delete the jobs.")
      setDeleting(false)
    }
  }

  let summary: { text: string; tone: "muted" | "error" }
  if (parsed === null) summary = { text: `Enter a whole number of days, from ${CLEANUP.minDays} to ${CLEANUP.maxDays.toLocaleString("en-US")}.`, tone: "error" }
  else if (!answer) summary = { text: "Counting…", tone: "muted" }
  else if ("error" in answer) summary = { text: answer.error, tone: "error" }
  else if (answer.count === 0) summary = { text: "No jobs are that old.", tone: "muted" }
  else summary = { text: `${jobCount(answer.count)} will be deleted.`, tone: "muted" }
  const busy = answer && "busy" in answer ? answer.busy : 0

  return (
    <>
      <DialogHeader>
        <DialogTitle>Delete old jobs</DialogTitle>
        <DialogDescription>
          Clear out jobs you found a while ago. They leave this list and stay gone when your workflows find them
          again. Nothing is erased, and you can undo it right after.
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-4">
        <div className="space-y-2">
          <label htmlFor="cleanup-days" className="text-sm font-medium">Found more than</label>
          <div className="flex items-center gap-2">
            <Input
              id="cleanup-days"
              type="number"
              inputMode="numeric"
              min={CLEANUP.minDays}
              max={CLEANUP.maxDays}
              value={days}
              onChange={(event) => setDays(event.target.value)}
              aria-invalid={parsed === null}
              className="w-24"
            />
            <span className="text-sm text-muted-foreground">days ago</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {CLEANUP.presets.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setDays(String(preset))}
                aria-pressed={parsed === preset}
                className={cn(
                  "rounded-full border px-2.5 py-0.5 text-xs transition-colors",
                  parsed === preset ? "border-primary bg-primary/10 font-medium text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {preset} days
              </button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">Counted from the Found date in the table.</p>
        </div>

        <label className="flex items-start gap-2.5 text-sm">
          <Checkbox className="mt-0.5" checked={keepEmailed} onCheckedChange={(value) => setKeepEmailed(value === true)} />
          <span>
            Keep jobs I have already emailed
            <span className="block text-xs text-muted-foreground">They stay in the list and under Sent.</span>
          </span>
        </label>

        <p
          role="status"
          aria-live="polite"
          className={cn("rounded-lg bg-muted/60 px-3 py-2 text-sm", summary.tone === "error" ? "text-destructive" : "text-foreground")}
        >
          {summary.text}
          {busy > 0 && (
            <span className="block text-xs text-muted-foreground">
              {busy} more {busy === 1 ? "is" : "are"} being emailed now, so {busy === 1 ? "it is" : "they are"} kept.
            </span>
          )}
        </p>
        {failure && <p role="alert" className="text-sm text-destructive">{failure}</p>}
      </div>

      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={deleting}>Cancel</Button>
        <Button variant="destructive" onClick={() => void remove()} disabled={!canDelete}>
          <Trash2 className="size-4" />
          {deleting ? "Deleting…" : count ? `Delete ${jobCount(count)}` : "Delete"}
        </Button>
      </DialogFooter>
    </>
  )
}
