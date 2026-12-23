"use client"

import { useState } from "react"
import Link from "next/link"
import { Bot, ChevronDown, Pencil, Send, Sparkles, Trash2, X } from "lucide-react"
import { toast } from "sonner"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { canContact } from "@/features/campaigns/job-rules"
import type { CampaignProfile } from "@/features/campaigns/profile"
import { describeRun, SEND_LIMITS, TYPICAL_GAP_MINUTES } from "@/features/campaigns/send-limits"
import type { CampaignCredential, CampaignJob } from "@/features/campaigns/types"
import { EmailSettingsDialog } from "./email-settings"
import { AiChoiceFields, PROVIDERS, useAiChoice } from "./use-ai-choice"

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`

/** Takes the person to the queue panel, which shows which of the emails are being written and how many are done. */
function showQueue() {
  const still = document.documentElement.dataset.motion === "reduce" || window.matchMedia("(prefers-reduced-motion: reduce)").matches
  document.getElementById("email-queue")?.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" })
}

/**
 * The bar under the table for the jobs that are ticked: choose the AI, then write drafts or write and send, or
 * delete them. The AI choices sit in one picker, so the bar stays a single row of actions.
 */
export function ActionBar({ jobs, credentials, hasResume, profile, onClear, onQueued, onDelete }: {
  jobs: CampaignJob[]
  credentials: CampaignCredential[]
  hasResume: boolean
  profile: CampaignProfile
  onClear: () => void
  onQueued: () => void
  onDelete: () => void
}) {
  // Models come from the chosen key; an empty credential uses the server key.
  const ai = useAiChoice(credentials)
  const { provider, model, credentialId, modelError } = ai
  const [busy, setBusy] = useState(false)
  const [confirmSend, setConfirmSend] = useState(false)
  const [settings, setSettings] = useState<"details" | "instructions" | null>(null)

  // Ticked jobs that can't be emailed (no address found, or already emailed) can still be deleted.
  // A job gets one email, even when it stores several HR addresses (you pick which on Review drafts).
  const emailable = jobs.filter(canContact)
  const emails = emailable.length

  const queue = async (mode: "prepare" | "send") => {
    setBusy(true)
    ai.remember()
    try {
      const response = await fetch("/api/campaign/outreach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobIds: emailable.map((job) => job.id), provider, model, mode, credentialId }),
      })
      const result = await response.json() as { queued?: number; skipped?: number; heldSummary?: string; minutes?: number; error?: string }
      if (!response.ok) throw new Error(result.error || "Could not queue the emails.")
      const left = [result.skipped ? `${result.skipped} already emailed` : "", result.heldSummary].filter(Boolean).join(", ")
      const leftOut = left ? ` Left out: ${left}.` : ""
      const spread = result.minutes && result.minutes > 1 ? ` The last one goes out in about ${result.minutes} min.` : ""
      if (result.queued) {
        toast.success(`${mode === "send" ? "Writing and sending" : "Writing drafts for"} ${result.queued} email${result.queued === 1 ? "" : "s"}.${spread}${leftOut}`, {
          action: { label: "See progress", onClick: showQueue },
        })
      } else {
        toast.warning(`Nothing to ${mode === "send" ? "send" : "write"}.${leftOut}`)
      }
      onQueued()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not queue the emails.")
    } finally {
      setBusy(false)
      setConfirmSend(false)
    }
  }

  // Drafts need a name for the signature; the button below opens the form.
  const ready = !busy && Boolean(model) && Boolean(profile.name) && emailable.length > 0
  const aiSummary = ai.summary

  return (
    <div className="sticky bottom-4 z-10 mx-3 mb-3 rounded-xl border bg-background/95 shadow-lg backdrop-blur">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2 p-3">
        <div className="mr-auto flex min-w-0 items-center gap-1.5">
          <Button variant="ghost" size="icon" className="size-8" aria-label="Clear selection" onClick={onClear}><X className="size-4" /></Button>
          <div className="min-w-0 leading-tight">
            <p className="text-sm font-medium">{plural(jobs.length, "job")} selected</p>
            <p className="truncate text-xs text-muted-foreground">
              {emailable.length === 0
                ? "None can be emailed"
                : emailable.length === jobs.length
                  ? `${plural(emails, "email")} to write`
                  : `${emailable.length} can be emailed · ${plural(emails, "email")}`}
            </p>
          </div>
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm" className="max-w-64 min-w-0" aria-label={`AI: ${PROVIDERS[provider]}, ${aiSummary}. Change`}>
                <Bot className="size-4 shrink-0" />
                <span className="truncate">{PROVIDERS[provider]} · {aiSummary}</span>
                <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
              </Button>
            </PopoverTrigger>
            <PopoverContent side="top" align="end" collisionPadding={12} className="w-80 max-w-[calc(100vw-1.5rem)] gap-4 p-4">
              <AiChoiceFields choice={ai} idPrefix="campaign-ai" />
              <p className="text-xs text-muted-foreground">The model is remembered for next time.</p>
            </PopoverContent>
          </Popover>

          <Button size="sm" variant="ghost" aria-haspopup="dialog" onClick={() => setSettings(profile.name ? "instructions" : "details")}>
            <Pencil className="size-4" />{profile.name ? "Instructions" : "Add your name"}
          </Button>
          <Button size="sm" variant="ghost" className="text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={onDelete}>
            <Trash2 className="size-4" />Delete
          </Button>
        </div>

        <div className="flex w-full gap-2 sm:w-auto">
          <Button size="sm" variant="outline" className="flex-1 sm:flex-none" disabled={!ready} title={emailable.length ? undefined : "None of the selected jobs can be emailed"} onClick={() => void queue("prepare")}>
            <Sparkles className="size-4" />Write drafts
          </Button>
          <Button size="sm" className="flex-1 sm:flex-none" disabled={!ready || !hasResume} title={hasResume ? undefined : "Upload your resume first"} aria-haspopup="dialog" onClick={() => setConfirmSend(true)}>
            <Send className="size-4" />Write & send
          </Button>
        </div>
      </div>

      {modelError && (
        <p className="border-t px-3 py-2 text-xs text-destructive">
          {modelError} <Link href="/credentials/new" className="underline">Add a key</Link>
        </p>
      )}

      <EmailSettingsDialog profile={profile} open={settings !== null} onOpenChange={(open) => !open && setSettings(null)} focus={settings ?? "details"} />

      <AlertDialog open={confirmSend} onOpenChange={setConfirmSend}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Write and send {emails} email{emails === 1 ? "" : "s"}?</AlertDialogTitle>
            <AlertDialogDescription>
              The AI writes each email and sends it from your Gmail with your resume attached, one at a time, about{" "}
              {TYPICAL_GAP_MINUTES} minutes apart. You will not review them first. To check the wording first, use Write drafts.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {/* How long it takes and what the spam protection will leave out, before the user commits. There is no daily cap of our own, so Gmail's is named. */}
          <p className="rounded-lg bg-muted/60 p-3 text-sm text-muted-foreground">
            {emails > 1 && <span className="mb-1 block font-medium text-foreground">Sending all {emails} takes {describeRun(emails)}.</span>}
            A job with several HR emails gets one, to the first address that may be emailed. At most {SEND_LIMITS.perCompany} per company in {SEND_LIMITS.companyDays} days, and addresses you already emailed are skipped.
            Gmail itself allows about 500 emails a day from a free account and 2,000 from Google Workspace.
          </p>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={busy} onClick={(event) => { event.preventDefault(); void queue("send") }}>
              {busy ? "Queueing…" : "Send"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
