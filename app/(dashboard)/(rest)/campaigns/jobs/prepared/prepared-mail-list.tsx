"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { ArrowUpRight, MailCheck, Send, Save } from "lucide-react"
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
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { UploadFileButton } from "@/features/files/components/upload-file-button"
import { canSendAnyway, TYPICAL_GAP_MINUTES } from "@/features/campaigns/send-limits"
import type { OutreachDraft } from "@/lib/outreach"

type DraftAttachment = NonNullable<OutreachDraft["attachment"]>

type Draft = {
  id: string
  jobTitle: string
  company: string
  contactEmail: string
  jobUrl: string
  provider: string
  model: string
  subject: string
  body: string
  status: string
  /** Why the last try to send it was held back. */
  error: string
  attachment: DraftAttachment
}

export function PreparedMailList({ drafts, resumeName }: { drafts: Draft[]; resumeName: string | null }) {
  const router = useRouter()
  const [values, setValues] = useState(drafts)
  const [selected, setSelected] = useState<string[]>([])
  const [message, setMessage] = useState("")
  const [busy, setBusy] = useState(false)
  // The draft the person is deciding to send anyway, past a repeat-contact warning.
  const [anywayDraft, setAnywayDraft] = useState<Draft | null>(null)
  const allSelected =
    values.length > 0 && values.every((draft) => selected.includes(draft.id))

  const setAttachment = (id: string, attachment: DraftAttachment) =>
    setValues((items) => items.map((item) => (item.id === id ? { ...item, attachment } : item)))

  const update = (id: string, key: "subject" | "body", value: string) =>
    setValues((items) =>
      items.map((item) => (item.id === id ? { ...item, [key]: value } : item))
    )

  const save = async (draft: Draft) => {
    const response = await fetch(
      "/api/campaign/outreach/drafts/" + encodeURIComponent(draft.id),
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subject: draft.subject, body: draft.body, attachment: draft.attachment }),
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
                event.target.checked ? values.map((draft) => draft.id) : []
              )
            }
            className="size-4 accent-primary"
          />
          <div>
            <p className="text-sm font-semibold">
              {selected.length} selected{" "}
              <span className="font-normal text-muted-foreground">
                of {values.length} drafts
              </span>
            </p>
            <p className="text-xs text-muted-foreground">
              They go out one at a time, about {TYPICAL_GAP_MINUTES} minutes apart.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {selected.length > 0 && (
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
            disabled={!selected.length || busy}
            onClick={() => void queue(selected)}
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

      {message && (
        <p
          role={message.startsWith("Queued ") ? "status" : "alert"}
          className="rounded-xl border bg-muted/30 px-4 py-3 text-sm"
        >
          {message}
        </p>
      )}

      <div className="space-y-4">
        {values.map((draft) => {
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
                  <a
                    href={draft.jobUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold hover:text-primary hover:underline"
                  >
                    {draft.jobTitle}
                    <ArrowUpRight className="ml-1 inline size-3.5" />
                  </a>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {draft.company} <span aria-hidden="true">·</span>{" "}
                    {draft.contactEmail}
                  </p>
                </div>
                <Badge variant="secondary" className="capitalize">
                  {draft.provider}
                </Badge>
                <Badge
                  variant="outline"
                  className="max-w-full font-mono text-xs"
                >
                  {draft.model}
                </Badge>
              </header>

              {draft.error && (
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b bg-amber-500/10 px-4 py-2 text-sm text-amber-800 sm:px-5 dark:text-amber-300">
                  <p className="min-w-0 flex-1 basis-64">Not sent yet: {draft.error}</p>
                  {/* Only for repeat contact: the daily limit and the Never email list can't be skipped. */}
                  {canSendAnyway(draft.error) && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="border-amber-600/40 bg-background/60 text-amber-900 hover:bg-background dark:text-amber-200"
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
                  <div>
                    <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                      Recipient
                    </p>
                    <p className="mt-1 text-sm font-medium break-all">
                      {draft.contactEmail}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                      Source job
                    </p>
                    <a
                      href={draft.jobUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1 inline-flex items-center gap-1 text-sm text-primary hover:underline"
                    >
                      View listing
                      <ArrowUpRight className="size-3.5" />
                    </a>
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
            It goes out in its turn, about {TYPICAL_GAP_MINUTES} minutes after the last email. The daily limit and your
            Never email list still apply.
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

/** Per email: the campaign resume, another uploaded file, or nothing. Saved with the draft. */
function AttachmentPicker({ value, resumeName, onChange }: {
  value: DraftAttachment
  resumeName: string | null
  onChange: (value: DraftAttachment) => void
}) {
  const [choosing, setChoosing] = useState(false)
  const selected = choosing ? "file" : value.type

  return (
    <div className="space-y-2 rounded-xl border bg-background p-3">
      <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Attachment</p>
      <NativeSelect
        aria-label="Attachment"
        size="sm"
        value={selected}
        onChange={(event) => {
          const next = event.target.value
          setChoosing(next === "file" && value.type !== "file")
          if (next === "resume" || next === "none") onChange({ type: next })
        }}
      >
        <NativeSelectOption value="resume">{resumeName ? `My resume (${resumeName})` : "My resume (none uploaded)"}</NativeSelectOption>
        <NativeSelectOption value="file">A different file</NativeSelectOption>
        <NativeSelectOption value="none">No attachment</NativeSelectOption>
      </NativeSelect>
      {value.type === "file" && !choosing && <p className="truncate text-sm">{value.fileName}</p>}
      {selected === "file" && (
        <UploadFileButton
          label={value.type === "file" ? "Choose another" : "Upload file"}
          onUploaded={(file) => { setChoosing(false); onChange({ type: "file", fileId: file.id, fileName: file.name }) }}
        />
      )}
      {selected === "resume" && !resumeName && <p className="text-xs text-destructive">Upload a resume on the campaign page, or pick another option.</p>}
      <p className="text-xs leading-5 text-muted-foreground">Applies to this email only. Saved when you press Save edits or Send.</p>
    </div>
  )
}
