"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { ArrowUpRight, MailCheck, Search, Send, Save, Trash2, X } from "lucide-react"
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
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { canSendAnyway, TYPICAL_GAP_MINUTES } from "@/features/campaigns/send-limits"
import { actOn, DRAFT_STATES, filterDrafts, type DraftState } from "@/features/campaigns/draft-filter"
import { AttachmentPicker, type DraftAttachment } from "./attachment-picker"
import { RecipientPicker } from "./recipient-picker"

type Draft = {
  id: string
  jobTitle: string
  company: string
  /** The address it goes to now. */
  contactEmail: string
  /** Every HR address of the job it can go to; more than one means the person picks. */
  choices: string[]
  /** Those of them that were already emailed. */
  emailed: string[]
  jobUrl: string
  provider: string
  model: string
  subject: string
  body: string
  status: string
  /** Why the last try to send it was held back. */
  error: string
  attachment: DraftAttachment
  /** Set on a follow-up: the email it goes after. `fromTemplate` when no AI could be reached and the app wrote it. */
  followUp: { sentAt: string; subject: string; body: string; fromTemplate: boolean } | null
}

// A fixed locale and time zone render the same on the server and in the browser.
const longDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "UTC" })

export function PreparedMailList({ drafts, resumeName }: { drafts: Draft[]; resumeName: string | null }) {
  const router = useRouter()
  const [values, setValues] = useState(drafts)
  const [selected, setSelected] = useState<string[]>([])
  const [message, setMessage] = useState("")
  const [busy, setBusy] = useState(false)
  // The draft the person is deciding to send anyway, past a repeat-contact warning.
  const [anywayDraft, setAnywayDraft] = useState<Draft | null>(null)
  const [query, setQuery] = useState("")
  const [state, setState] = useState<DraftState>("all")
  const [confirmDelete, setConfirmDelete] = useState(false)
  // What the search and the filter show. Selecting, sending and deleting only ever act on these, so a draft that is
  // hidden is never sent or removed by accident.
  const shown = filterDrafts(values, query, state)
  const chosen = actOn(selected, shown)
  const filtered = query.trim() !== "" || state !== "all"
  const allSelected = shown.length > 0 && shown.every((draft) => selected.includes(draft.id))

  const refine = (nextQuery: string, nextState: DraftState) => {
    setQuery(nextQuery)
    setState(nextState)
    setSelected((ids) => actOn(ids, filterDrafts(values, nextQuery, nextState)))
  }

  const setAttachment = (id: string, attachment: DraftAttachment) =>
    setValues((items) => items.map((item) => (item.id === id ? { ...item, attachment } : item)))

  const update = (id: string, key: "subject" | "body", value: string) =>
    setValues((items) =>
      items.map((item) => (item.id === id ? { ...item, [key]: value } : item))
    )

  // A reason it was held back is about the address it had, so a new address starts without one.
  const choose = (id: string, contactEmail: string) =>
    setValues((items) =>
      items.map((item) => (item.id === id && item.contactEmail !== contactEmail ? { ...item, contactEmail, error: "" } : item))
    )

  const save = async (draft: Draft) => {
    const response = await fetch(
      "/api/campaign/outreach/drafts/" + encodeURIComponent(draft.id),
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subject: draft.subject, body: draft.body, attachment: draft.attachment, contactEmail: draft.contactEmail }),
      }
    )
    const result = (await response.json()) as { error?: string }
    if (!response.ok) throw new Error(result.error || "Could not save draft.")
  }

  /** Saves the edits of these drafts and queues them. `anyway` sends past the repeat-contact warnings only. */
  const queue = async (ids: string[], anyway = false) => {
    setBusy(true)
    setMessage("")
    try {
      for (const id of ids) {
        const draft = values.find((item) => item.id === id)
        if (draft) await save(draft)
      }

      const response = await fetch("/api/campaign/outreach/drafts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids, anyway }),
      })
      const result = (await response.json()) as {
        queued?: number
        queuedIds?: string[]
        held?: { id: string; reason: string }[]
        heldSummary?: string
        minutes?: number
        error?: string
      }
      if (!response.ok)
        throw new Error(result.error || "Could not queue selected drafts.")

      // Queued drafts leave the list; held ones stay, each with its reason.
      const queuedIds = new Set(result.queuedIds)
      const reasons = new Map(result.held?.map((item) => [item.id, item.reason]))
      setValues((items) =>
        items
          .filter((item) => !queuedIds.has(item.id))
          .map((item) => ({ ...item, error: reasons.get(item.id) ?? item.error }))
      )
      const notSent = result.heldSummary ? ` Not sent: ${result.heldSummary}.` : ""
      const spread = result.minutes && result.minutes > 1 ? ` The last one goes out in about ${result.minutes} min.` : ""
      setMessage(
        result.queued
          ? `Queued ${result.queued} email${result.queued === 1 ? "" : "s"} for sending.${spread} You can stop them from the campaign page.${notSent}`
          : `Nothing queued.${notSent}`
      )
      // Sending one anyway leaves the rest of the selection as it was; "Send selected" starts over.
      setSelected(anyway ? (current) => current.filter((id) => !queuedIds.has(id)) : [])
      router.refresh()
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not send drafts."
      )
    } finally {
      setBusy(false)
    }
  }

  const remove = async (ids: string[]) => {
    setBusy(true)
    setMessage("")
    try {
      const response = await fetch("/api/campaign/outreach/drafts", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      })
      const result = (await response.json().catch(() => ({}))) as { deleted?: number; error?: string }
      if (!response.ok) throw new Error(result.error || "Could not delete the drafts.")
      const gone = new Set(ids)
      setValues((items) => items.filter((item) => !gone.has(item.id)))
      setSelected((current) => current.filter((id) => !gone.has(id)))
      const count = result.deleted ?? 0
      setMessage(`Deleted ${count} draft${count === 1 ? "" : "s"}. The job${count === 1 ? "" : "s"} can be written again from the job table.`)
      router.refresh()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not delete the drafts.")
    } finally {
      setBusy(false)
      setConfirmDelete(false)
    }
  }

  if (!values.length) {
    return (
      <div className="rounded-2xl border border-dashed px-6 py-14 text-center">
        <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <MailCheck className="size-6" />
        </div>
        <h2 className="font-semibold">No drafts waiting for review</h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
          Choose jobs with recruiter emails and prepare drafts. They will appear
          here for editing before you send.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="sticky top-3 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-background/95 p-4 shadow-sm backdrop-blur">
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="checkbox"
            aria-label={
              allSelected ? "Clear all selected drafts" : "Select all drafts"
            }
            checked={allSelected}
            onChange={(event) =>
              setSelected(
                event.target.checked ? shown.map((draft) => draft.id) : []
              )
            }
            className="size-4 accent-primary"
          />
          <div>
            <p className="text-sm font-semibold">
              {chosen.length} selected{" "}
              <span className="font-normal text-muted-foreground">
                of {filtered ? `${shown.length} shown (${values.length} drafts)` : `${values.length} drafts`}
              </span>
            </p>
            <p className="text-xs text-muted-foreground">
              They go out one at a time, about {TYPICAL_GAP_MINUTES} minutes apart.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {chosen.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => setSelected([])}
            >
              Clear
            </Button>
          )}
          <Button
            variant="outline"
            className="text-destructive hover:text-destructive"
            disabled={!chosen.length || busy}
            onClick={() => setConfirmDelete(true)}
          >
            <Trash2 className="size-4" />
            Delete selected
          </Button>
          <Button
            disabled={!chosen.length || busy}
            onClick={() => void queue(chosen)}
          >
            {busy ? (
              <MailCheck className="size-4 animate-pulse" />
            ) : (
              <Send className="size-4" />
            )}
            {busy ? "Queueing…" : "Send selected"}
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-56 flex-1 basis-64">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            aria-label="Search drafts"
            value={query}
            onChange={(event) => refine(event.target.value, state)}
            placeholder="Search job, company, email"
            className="bg-background pl-9"
          />
        </div>
        <div
          className="flex flex-wrap gap-1.5"
          role="group"
          aria-label="Show drafts"
          data-pika="free"
        >
          {DRAFT_STATES.map((option) => (
            <Button
              key={option.value}
              size="sm"
              variant={state === option.value ? "default" : "outline"}
              aria-pressed={state === option.value}
              onClick={() => refine(query, option.value)}
            >
              {option.label}
            </Button>
          ))}
        </div>
        {filtered && (
          <Button variant="ghost" size="sm" onClick={() => refine("", "all")}>
            <X className="size-4" />
            Clear filters
          </Button>
        )}
      </div>

      {message && (
        <p
          role={message.startsWith("Queued ") || message.startsWith("Deleted ") ? "status" : "alert"}
          className="rounded-xl border bg-muted/30 px-4 py-3 text-sm"
        >
          {message}
        </p>
      )}

      {!shown.length && (
        <p role="status" className="rounded-2xl border border-dashed px-6 py-10 text-center text-sm text-muted-foreground">
          No drafts match{query.trim() ? ` "${query.trim()}"` : ""}.{" "}
          <button type="button" className="text-primary underline" onClick={() => refine("", "all")}>
            Clear filters
          </button>
        </p>
      )}

      <div className="space-y-4">
        {shown.map((draft) => {
          const isSelected = selected.includes(draft.id)

          return (
            <article
              key={draft.id}
              className="overflow-hidden rounded-2xl border bg-card shadow-sm transition-colors"
              data-state={isSelected ? "selected" : undefined}
            >
              <header className="flex flex-wrap items-start gap-3 border-b bg-muted/20 px-4 py-4 sm:px-5">
                <input
                  className="mt-1 size-4 accent-primary"
                  type="checkbox"
                  aria-label={"Select draft for " + draft.jobTitle}
                  checked={isSelected}
                  onChange={(event) =>
                    setSelected((ids) =>
                      event.target.checked
                        ? Array.from(new Set([...ids, draft.id]))
                        : ids.filter((id) => id !== draft.id)
                    )
                  }
                />
                <div className="min-w-0 flex-1">
                  {/* A job added by hand may have no link. */}
                  {draft.jobUrl ? (
                    <a
                      href={draft.jobUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="font-semibold hover:text-primary hover:underline"
                    >
                      {draft.jobTitle}
                      <ArrowUpRight className="ml-1 inline size-3.5" />
                    </a>
                  ) : (
                    <p className="font-semibold">{draft.jobTitle}</p>
                  )}
                  <p className="mt-1 text-sm text-muted-foreground">
                    {draft.company} <span aria-hidden="true">·</span>{" "}
                    {draft.contactEmail}
                  </p>
                </div>
                {draft.followUp && (
                  <Badge className="bg-sky-500/12 text-sky-800 dark:text-sky-300">Follow-up</Badge>
                )}
                {draft.followUp?.fromTemplate ? (
                  <Badge variant="secondary" title="The AI could not be reached, so the app wrote this one. Change it as you like.">
                    Written without AI
                  </Badge>
                ) : (
                  <>
                    <Badge variant="secondary" className="capitalize">
                      {draft.provider}
                    </Badge>
                    <Badge
                      variant="outline"
                      className="max-w-full font-mono text-xs"
                    >
                      {draft.model}
                    </Badge>
                  </>
                )}
              </header>

              {draft.error && (
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b bg-amber-500/10 px-4 py-2 text-sm text-amber-800 sm:px-5 dark:text-amber-300">
                  <p className="min-w-0 flex-1 basis-64">Not sent yet: {draft.error}</p>
                  {/* Only for repeat contact: the Never email list can't be skipped. */}
                  {canSendAnyway(draft.error) && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="border-amber-600/40 bg-background/60 text-amber-900 hover:bg-background dark:text-amber-200"
                      aria-haspopup="dialog"
                      disabled={busy}
                      onClick={() => setAnywayDraft(draft)}
                    >
                      <Send className="size-3.5" />
                      Send anyway
                    </Button>
                  )}
                </div>
              )}

              <div className="grid lg:grid-cols-[minmax(0,1fr)_260px]">
                <div className="space-y-4 p-4 sm:p-5">
                  <label className="block space-y-2 text-sm font-medium">
                    Email subject
                    <Input
                      value={draft.subject}
                      onChange={(event) =>
                        update(draft.id, "subject", event.target.value)
                      }
                      placeholder="Subject line"
                      className="bg-background"
                    />
                  </label>
                  <label className="block space-y-2 text-sm font-medium">
                    Message
                    <Textarea
                      className="min-h-48 resize-y bg-background leading-6"
                      value={draft.body}
                      onChange={(event) =>
                        update(draft.id, "body", event.target.value)
                      }
                      placeholder="Your personalized message"
                    />
                  </label>
                  {draft.followUp?.sentAt && (
                    <details className="rounded-xl border bg-muted/20 px-3.5 py-2.5 text-sm">
                      <summary className="cursor-pointer text-muted-foreground">
                        Your first email, sent {longDate.format(new Date(draft.followUp.sentAt))}, is quoted below this one
                      </summary>
                      <p className="mt-2.5 font-medium">{draft.followUp.subject}</p>
                      <p className="mt-1 leading-6 break-words whitespace-pre-wrap text-muted-foreground">{draft.followUp.body}</p>
                    </details>
                  )}
                  <div className="flex justify-end">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        void save(draft)
                          .then(() => setMessage("Draft saved."))
                          .catch((error) => setMessage(error.message))
                      }
                    >
                      <Save className="size-4" />
                      Save edits
                    </Button>
                  </div>
                </div>

                <aside className="space-y-4 border-t bg-muted/15 p-4 sm:p-5 lg:border-t-0 lg:border-l">
                  {/* A job can store several HR addresses but gets one email: the person picks who gets it. */}
                  {draft.choices.length > 1 ? (
                    <RecipientPicker
                      choices={draft.choices}
                      value={draft.contactEmail}
                      emailed={draft.emailed}
                      disabled={busy}
                      onChange={(email) => choose(draft.id, email)}
                    />
                  ) : (
                    <div>
                      <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                        Recipient
                      </p>
                      <p className="mt-1 text-sm font-medium break-all">
                        {draft.contactEmail}
                      </p>
                    </div>
                  )}
                  <div>
                    <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                      Source job
                    </p>
                    {draft.jobUrl ? (
                      <a
                        href={draft.jobUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1 inline-flex items-center gap-1 text-sm text-primary hover:underline"
                      >
                        View listing
                        <ArrowUpRight className="size-3.5" />
                      </a>
                    ) : (
                      <p className="mt-1 text-sm text-muted-foreground">Added by you, no link</p>
                    )}
                  </div>
                  <AttachmentPicker
                    value={draft.attachment}
                    resumeName={resumeName}
                    onChange={(attachment) => setAttachment(draft.id, attachment)}
                  />
                </aside>
              </div>
            </article>
          )
        })}
      </div>

      <AlertDialog open={confirmDelete} onOpenChange={(open) => !open && !busy && setConfirmDelete(false)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete {chosen.length} draft{chosen.length === 1 ? "" : "s"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              The written email{chosen.length === 1 ? " is" : "s are"} removed from this list, with any changes you made.
              Nothing is sent. The job{chosen.length === 1 ? "" : "s"} stay{chosen.length === 1 ? "s" : ""} in your table, so you can write {chosen.length === 1 ? "it" : "them"} again.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Keep them</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={(event) => {
                event.preventDefault()
                void remove(chosen)
              }}
            >
              {busy ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={anywayDraft !== null} onOpenChange={(open) => !open && !busy && setAnywayDraft(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Send this email anyway?</AlertDialogTitle>
            <AlertDialogDescription>
              {anywayDraft?.error} Writing to the same address or company again can look like spam, and if they report
              it, Gmail may start filing your emails as spam.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <p className="rounded-lg bg-muted/60 p-3 text-sm text-muted-foreground">
            It goes out in its turn, about {TYPICAL_GAP_MINUTES} minutes after the last email. Your Never email list
            still applies.
          </p>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={(event) => {
                event.preventDefault()
                const draft = anywayDraft
                if (draft) void queue([draft.id], true).finally(() => setAnywayDraft(null))
              }}
            >
              {busy ? "Queueing…" : "Send anyway"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
