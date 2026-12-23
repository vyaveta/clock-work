"use client"

import { useEffect, useId, useRef, useState, type ReactNode } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Bot, CircleAlert, MailCheck, Plus, RefreshCw, Save, Send, Sparkles } from "lucide-react"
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
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { checkManualJob, MANUAL_LIMITS, type ManualJobField, type ManualJobProblem } from "@/features/campaigns/manual-job"
import type { CampaignProfile } from "@/features/campaigns/profile"
import { canSendAnyway, TYPICAL_GAP_MINUTES } from "@/features/campaigns/send-limits"
import type { CampaignCredential } from "@/features/campaigns/types"
import { cn } from "@/lib/utils"
import { EmailSettingsDialog } from "./email-settings"
import { AttachmentPicker, type DraftAttachment } from "./prepared/attachment-picker"
import { RecipientPicker } from "./prepared/recipient-picker"
import { AiChoiceFields, PROVIDERS, useAiChoice } from "./use-ai-choice"

type Form = Record<ManualJobField, string>
const BLANK: Form = { company: "", emails: "", description: "", title: "", link: "", location: "", notes: "" }

type Phase = "form" | "writing" | "failed" | "late" | "review" | "done"
type Stage = "waiting" | "writing" | "written"
/** `choices`: every HR address of the job it can go to (several means the person picks); `emailed`: those already emailed. */
type Mail = {
  to: string
  choices: string[]
  emailed: string[]
  subject: string
  body: string
  attachment: DraftAttachment
  written: { to: string; subject: string; body: string; attachment: DraftAttachment }
}
type Settings = "details" | "instructions"

/** How often the page asks whether the email is written, and how long it keeps asking before it says so. */
const POLL_MS = 2000
const GIVE_UP_MS = 4 * 60_000
/** Emails are written one after another, so one can wait behind others; after this long without a start, say what to check. */
const SLOW_MS = 40_000

/** Why no email was queued, in words. `saved`: the job itself was just saved by the same request. */
function notQueued(result: { held?: number; skipped?: number }, saved: boolean) {
  if (result.held) return `${saved ? "The job is saved, but its" : "Its"} address is on your Never email list, so no email was written.`
  if (result.skipped) return `${saved ? "You already added this job, and its" : "Its"} email is already queued or sent.${saved ? " Find it in the table." : ""}`
  return `${saved ? "The job is saved, but no" : "No"} email could be queued.`
}

/** The footer stays in view while a tall dialog scrolls on a short window. Its tint is opaque so the text behind it does not show through. */
const STICKY_FOOTER = "sticky -bottom-4 z-10 bg-[color-mix(in_oklab,var(--muted)_50%,var(--popover))]"

async function call<T>(url: string, method: "POST" | "PATCH", body: unknown, fallback: string): Promise<T> {
  const response = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
  const result = await response.json().catch(() => ({})) as T & { error?: string; field?: ManualJobField }
  if (!response.ok) throw Object.assign(new Error(result.error || fallback), { field: result.field })
  return result
}

/** "Add a job": the button for the campaign page's header and the dialog it opens. */
export function AddJob({ credentials, resumeName, profile }: { credentials: CampaignCredential[]; resumeName: string | null; profile: CampaignProfile }) {
  const [open, setOpen] = useState(false)
  // Why closing now would lose something (words typed, changes to the email), or null when nothing would be lost.
  const [guard, setGuard] = useState<string | null>(null)
  const [confirmClose, setConfirmClose] = useState(false)
  const [settings, setSettings] = useState<Settings | null>(null)
  const close = () => {
    setOpen(false)
    setGuard(null)
    setConfirmClose(false)
  }

  return (
    <>
      <Button variant="outline" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <Plus className="size-4" />Add a job
      </Button>
      {/* The X, the Escape key and a click outside all ask first when something would be lost. */}
      <Dialog open={open} onOpenChange={(next) => (next ? setOpen(true) : guard ? setConfirmClose(true) : close())}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
          {/* Its own component, so everything starts again each time the dialog opens. */}
          <AddJobFlow
            credentials={credentials}
            resumeName={resumeName}
            profile={profile}
            onClose={close}
            onGuard={setGuard}
            onSettings={setSettings}
          />
          {/* These two open on top of the dialog. They sit inside it (not beside it) so that a click on them is a click
              inside the dialog: beside it, a click that closes one of them would count as a click outside and dismiss
              the dialog underneath. */}
          <AlertDialog open={confirmClose} onOpenChange={setConfirmClose}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Close without saving?</AlertDialogTitle>
                <AlertDialogDescription>{guard}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Keep editing</AlertDialogCancel>
                <AlertDialogAction onClick={close}>Close anyway</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
          <EmailSettingsDialog profile={profile} open={settings !== null} onOpenChange={(next) => !next && setSettings(null)} focus={settings ?? "details"} />
        </DialogContent>
      </Dialog>
    </>
  )
}

function AddJobFlow({ credentials, resumeName, profile, onClose, onGuard, onSettings }: {
  credentials: CampaignCredential[]
  resumeName: string | null
  profile: CampaignProfile
  onClose: () => void
  onGuard: (guard: string | null) => void
  onSettings: (settings: Settings) => void
}) {
  const router = useRouter()
  const ids = useId()
  const ai = useAiChoice(credentials)
  const [phase, setPhase] = useState<Phase>("form")
  const [form, setForm] = useState<Form>(BLANK)
  const [problem, setProblem] = useState<ManualJobProblem | null>(null)
  const [message, setMessage] = useState("")
  const [busy, setBusy] = useState<"adding" | "writing" | "saving" | "sending" | null>(null)
  const [showAi, setShowAi] = useState(false)
  const [job, setJob] = useState<{ id: string; company: string } | null>(null)
  // The form as it was when the job was saved: what is typed now only counts as lost if it differs from this.
  const [savedForm, setSavedForm] = useState<string | null>(null)
  const [draftId, setDraftId] = useState("")
  const [stage, setStage] = useState<Stage>("waiting")
  const [slow, setSlow] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [writeError, setWriteError] = useState("")
  const [mail, setMail] = useState<Mail | null>(null)
  const [held, setHeld] = useState("")
  const [confirm, setConfirm] = useState<"anyway" | "rewrite" | null>(null)
  const [minutes, setMinutes] = useState(0)
  // How many more addresses were given. There is one email: the person picks which address it goes to.
  const [others, setOthers] = useState(0)
  const fields = useRef<Partial<Record<ManualJobField, HTMLElement | null>>>({})
  // The note under the form or the email (why it was held, or what went wrong): on a short window it is below the fold.
  const note = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (held || message) note.current?.scrollIntoView({ block: "nearest" })
  }, [held, message])

  const typed = Object.values(form).some((value) => value.trim()) && JSON.stringify(form) !== savedForm
  const edited = mail
    ? mail.to !== mail.written.to || mail.subject !== mail.written.subject || mail.body !== mail.written.body || JSON.stringify(mail.attachment) !== JSON.stringify(mail.written.attachment)
    : false
  useEffect(() => {
    onGuard(
      phase === "form" && typed ? "What you typed has not been added to your jobs yet."
        : phase === "review" && edited ? "Your changes to the email are not saved. The email as the AI wrote it stays on Review drafts."
          : null,
    )
  }, [phase, typed, edited, onGuard])

  const set = (field: ManualJobField, value: string) => {
    setForm((current) => ({ ...current, [field]: value }))
    setProblem((current) => (current?.field === field ? null : current))
    setMessage("")
  }
  const fail = (found: ManualJobProblem) => {
    setProblem(found)
    fields.current[found.field]?.focus()
  }

  // Once the email is queued, ask whether it is written; the text is shown for review as soon as it is.
  useEffect(() => {
    if (phase !== "writing" || !draftId) return
    const controller = new AbortController()
    const started = Date.now()
    let timer: ReturnType<typeof setTimeout> | undefined
    const poll = async () => {
      try {
        const response = await fetch(`/api/campaign/outreach/drafts/${encodeURIComponent(draftId)}`, { signal: controller.signal, cache: "no-store" })
        const result = await response.json().catch(() => ({})) as {
          status?: string; phase?: Stage | null; subject?: string; body?: string; error?: string; contactEmail?: string; choices?: string[]; emailed?: string[]; attachment?: DraftAttachment
        }
        if (response.status === 404) {
          setWriteError("The email is gone. It was probably stopped from the campaign page.")
          setPhase("failed")
          return
        }
        if (response.ok && result.status === "drafted") {
          const subject = result.subject ?? ""
          const body = result.body ?? ""
          const attachment = result.attachment ?? { type: "resume" }
          const to = result.contactEmail ?? ""
          const choices = result.choices?.length ? result.choices : to ? [to] : []
          setMail({ to, choices, emailed: result.emailed ?? [], subject, body, attachment, written: { to, subject, body, attachment } })
          setPhase("review")
          router.refresh()
          return
        }
        if (response.ok && result.status === "failed") {
          setWriteError(result.error || "The email could not be written.")
          setPhase("failed")
          return
        }
        if (response.ok) {
          const now = result.phase ?? "waiting"
          setStage(now)
          setSlow(now === "waiting" && Date.now() - started > SLOW_MS)
        }
      } catch {
        // The connection dropped for a moment: the next try may get through.
        if (controller.signal.aborted) return
      }
      if (Date.now() - started > GIVE_UP_MS) {
        setPhase("late")
        return
      }
      timer = setTimeout(poll, POLL_MS)
    }
    void poll()
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [phase, draftId, attempt, router])

  const company = job?.company || form.company.trim()

  /** Saves the job; with `write`, also has the AI write its email, which is then shown here to read and send. */
  const add = async (write: boolean) => {
    setMessage("")
    const checked = checkManualJob(form)
    if ("problem" in checked) return fail(checked.problem)
    if (write && !profile.name) return setMessage("Add your name first: it goes in the signature of the email.")
    if (write && !ai.model) return setMessage("Choose the AI that writes the email first.")
    setBusy(write ? "writing" : "adding")
    if (write) ai.remember()
    try {
      const result = await call<{ job: { id: string }; queued?: number; held?: number; skipped?: number; draftIds?: string[] }>(
        "/api/campaign/jobs/manual",
        "POST",
        { ...form, ...(write ? { write: { provider: ai.provider, model: ai.model, credentialId: ai.credentialId } } : {}) },
        "Could not add the job.",
      )
      // The job is in the list now.
      router.refresh()
      if (!write) {
        toast.success(`Added ${checked.job.title || "the job"} at ${checked.job.company}`, { description: "Tick it in the table to write and send its email." })
        onClose()
        return
      }
      setJob({ id: result.job.id, company: checked.job.company })
      setSavedForm(JSON.stringify(form))
      if (!result.queued || !result.draftIds?.[0]) {
        setMessage(notQueued(result, true))
        return
      }
      setDraftId(result.draftIds[0])
      setOthers(checked.job.emails.length - 1)
      setStage("waiting")
      setSlow(false)
      setPhase("writing")
    } catch (error) {
      const field = (error as { field?: ManualJobField }).field
      const text = error instanceof Error ? error.message : "Could not add the job."
      if (field) fail({ field, message: text })
      else setMessage(text)
    } finally {
      setBusy(null)
    }
  }

  /** Has the AI write this job's email again, for a failed try or one the person did not like. */
  const writeAgain = async () => {
    if (!job) return
    setMessage("")
    setConfirm(null)
    setBusy("writing")
    ai.remember()
    try {
      const result = await call<{ queued?: number; held?: number; skipped?: number }>(
        "/api/campaign/outreach",
        "POST",
        { jobIds: [job.id], provider: ai.provider, model: ai.model, mode: "prepare", credentialId: ai.credentialId, includeEmailed: true },
        "Could not queue the email.",
      )
      if (!result.queued) {
        setMessage(notQueued(result, false))
        return
      }
      setHeld("")
      setStage("waiting")
      setSlow(false)
      setAttempt((count) => count + 1)
      setPhase("writing")
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not queue the email.")
    } finally {
      setBusy(null)
    }
  }

  const save = () => call("/api/campaign/outreach/drafts/" + encodeURIComponent(draftId), "PATCH", { subject: mail!.subject, body: mail!.body, attachment: mail!.attachment, contactEmail: mail!.to }, "Could not save the email.")

  const saveForLater = async () => {
    if (!mail) return
    setMessage("")
    setBusy("saving")
    try {
      await save()
      toast.success("Saved to Review drafts", { action: { label: "Open", onClick: () => router.push("/campaigns/jobs/prepared") } })
      router.refresh()
      onClose()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save the email.")
    } finally {
      setBusy(null)
    }
  }

  /** Saves the person's edits and queues the email. `anyway` sends past the repeat-contact warnings only. */
  const send = async (anyway = false) => {
    if (!mail) return
    setMessage("")
    setHeld("")
    setConfirm(null)
    setBusy("sending")
    try {
      await save()
      const result = await call<{ queued?: number; held?: { id: string; reason: string }[]; minutes?: number }>(
        "/api/campaign/outreach/drafts", "POST", { ids: [draftId], anyway }, "Could not send the email.",
      )
      router.refresh()
      if (result.queued) {
        setMinutes(result.minutes ?? 0)
        setPhase("done")
      } else {
        setHeld(result.held?.[0]?.reason || "It could not be queued. It is still on Review drafts.")
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not send the email.")
    } finally {
      setBusy(null)
    }
  }

  const startOver = () => {
    setForm(BLANK)
    setProblem(null)
    setMessage("")
    setJob(null)
    setSavedForm(null)
    setDraftId("")
    setMail(null)
    setHeld("")
    setOthers(0)
    setPhase("form")
  }

  const attachmentMissing = mail?.attachment.type === "resume" && !resumeName
  const canSend = Boolean(mail && mail.subject.trim() && mail.body.trim() && !attachmentMissing && !busy)

  const titles: Record<Phase, [string, ReactNode]> = {
    form: ["Add a job you found", "Paste the job post and its HR email. The AI writes the email from your resume, you read it, then it goes out from your Gmail."],
    writing: ["Writing your email", `For ${company}`],
    failed: ["The email was not written", `For ${company}`],
    late: ["Still writing", `For ${company}`],
    review: ["Check your email", mail ? `To ${mail.to}. Change anything you like, then send it.` : ""],
    done: ["Email queued", `To ${mail?.to ?? ""}`],
  }
  const [title, description] = titles[phase]

  return (
    <>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>

      {phase === "form" && (
        <>
          {!profile.name && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-900 dark:text-amber-200">
              <p className="min-w-0 flex-1 basis-56">Add your name first. It goes in the signature of every email.</p>
              <Button type="button" size="sm" variant="outline" aria-haspopup="dialog" onClick={() => onSettings("details")}>Add your name</Button>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <FormRow id={`${ids}-company`} label="Company name" error={problem?.field === "company" ? problem.message : ""}>
              <Input
                id={`${ids}-company`}
                ref={(element) => { fields.current.company = element }}
                value={form.company}
                onChange={(event) => set("company", event.target.value)}
                aria-invalid={problem?.field === "company"}
                placeholder="Acme Technologies"
                autoComplete="off"
                autoFocus
              />
            </FormRow>
            <FormRow
              id={`${ids}-emails`}
              label="HR or company email"
              hint="From the job post. Add up to 3, separated by commas."
              error={problem?.field === "emails" ? problem.message : ""}
            >
              <Input
                id={`${ids}-emails`}
                ref={(element) => { fields.current.emails = element }}
                value={form.emails}
                onChange={(event) => set("emails", event.target.value)}
                aria-invalid={problem?.field === "emails"}
                placeholder="hr@acme.com"
                inputMode="email"
                autoComplete="off"
                spellCheck={false}
              />
            </FormRow>
          </div>

          <FormRow
            id={`${ids}-description`}
            label="Job description"
            error={problem?.field === "description" ? problem.message : ""}
            aside={<span className={cn("text-xs tabular-nums text-muted-foreground", form.description.length > MANUAL_LIMITS.description && "text-destructive")}>{form.description.length.toLocaleString("en-US")} / {MANUAL_LIMITS.description.toLocaleString("en-US")}</span>}
          >
            <Textarea
              id={`${ids}-description`}
              ref={(element) => { fields.current.description = element }}
              value={form.description}
              onChange={(event) => set("description", event.target.value)}
              aria-invalid={problem?.field === "description"}
              placeholder="Paste the whole job post here: the role, what they need, and anything they ask for in the email."
              className="max-h-64 min-h-28 overflow-y-auto leading-6"
            />
          </FormRow>

          <div className="grid gap-4 sm:grid-cols-3">
            <FormRow id={`${ids}-title`} label="Job title" optional error={problem?.field === "title" ? problem.message : ""}>
              <Input
                id={`${ids}-title`}
                ref={(element) => { fields.current.title = element }}
                value={form.title}
                onChange={(event) => set("title", event.target.value)}
                aria-invalid={problem?.field === "title"}
                placeholder="Frontend developer"
                autoComplete="off"
              />
            </FormRow>
            <FormRow id={`${ids}-location`} label="Location" optional error={problem?.field === "location" ? problem.message : ""}>
              <Input
                id={`${ids}-location`}
                ref={(element) => { fields.current.location = element }}
                value={form.location}
                onChange={(event) => set("location", event.target.value)}
                aria-invalid={problem?.field === "location"}
                placeholder="Pune, or Remote"
                autoComplete="off"
              />
            </FormRow>
            <FormRow id={`${ids}-link`} label="Job link" optional error={problem?.field === "link" ? problem.message : ""}>
              <Input
                id={`${ids}-link`}
                ref={(element) => { fields.current.link = element }}
                value={form.link}
                onChange={(event) => set("link", event.target.value)}
                aria-invalid={problem?.field === "link"}
                placeholder="https://www.linkedin.com/jobs/view/…"
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
              />
            </FormRow>
          </div>
          <FormRow
            id={`${ids}-notes`}
            label="Notes for the email"
            optional
            error={problem?.field === "notes" ? problem.message : ""}
            hint="Anything the email should say or follow, such as who referred you."
          >
            <Textarea
              id={`${ids}-notes`}
              ref={(element) => { fields.current.notes = element }}
              value={form.notes}
              onChange={(event) => set("notes", event.target.value)}
              aria-invalid={problem?.field === "notes"}
              placeholder="A friend, Priya, referred me. Mention my payments project."
              className="max-h-32 min-h-14 overflow-y-auto leading-6"
            />
          </FormRow>

          <div className="rounded-lg border bg-muted/30 p-3">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
              <Bot className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate">Written by {PROVIDERS[ai.provider]} · {ai.summary}</span>
              <Button type="button" variant="ghost" size="sm" aria-expanded={showAi || Boolean(ai.modelError)} onClick={() => setShowAi((value) => !value)}>
                {showAi ? "Done" : "Change AI"}
              </Button>
              <Button type="button" variant="ghost" size="sm" aria-haspopup="dialog" onClick={() => onSettings("instructions")}>Email instructions</Button>
            </div>
            {(showAi || ai.modelError) && (
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <AiChoiceFields choice={ai} idPrefix={`${ids}-ai`} />
              </div>
            )}
            {ai.modelError && (
              <p className="mt-2 text-xs text-destructive">
                <Link href="/credentials/new" className="underline">Add a key</Link>{" "}or pick another one above.
              </p>
            )}
          </div>

          {message && <div ref={note} className="scroll-mb-24"><p role="alert" className="text-sm text-destructive">{message}</p></div>}
          <DialogFooter className={STICKY_FOOTER}>
            <Button variant="ghost" onClick={onClose} disabled={busy !== null}>Cancel</Button>
            <Button variant="outline" data-pika="ask" onClick={() => void add(false)} disabled={busy !== null}>
              {busy === "adding" ? "Adding…" : "Only add to my jobs"}
            </Button>
            <Button onClick={() => void add(true)} disabled={busy !== null || !profile.name || !ai.model} title={!profile.name ? "Add your name first: it goes in the signature of every email" : !ai.model ? "Choose the AI that writes the email first" : undefined}>
              {busy === "writing" ? <Spinner /> : <Sparkles className="size-4" />}
              {busy === "writing" ? "Adding…" : "Write the email"}
            </Button>
          </DialogFooter>
        </>
      )}

      {phase === "writing" && (
        <>
          <div className="flex flex-col items-center gap-3 py-8 text-center" aria-live="polite">
            <Spinner className="size-6 text-primary" />
            <p className="font-medium">{stage === "waiting" ? "Waiting for its turn…" : "Writing your email…"}</p>
            <p className="max-w-md text-sm text-muted-foreground">
              This usually takes under a minute. You can close this window: the email will be on Review drafts when it is ready.
            </p>
            <OthersNote others={others} />
            {slow && (
              <p className="max-w-md rounded-lg bg-muted/60 px-3 py-2 text-sm text-muted-foreground">
                Still waiting. Emails are written one at a time, so this one may be behind others you queued. If nothing moves, check that the Inngest server is running.
              </p>
            )}
          </div>
          <DialogFooter><Button variant="outline" onClick={onClose}>Close</Button></DialogFooter>
        </>
      )}

      {phase === "failed" && (
        <>
          <div className="flex flex-col items-center gap-3 py-6 text-center">
            <span className="flex size-11 items-center justify-center rounded-full bg-destructive/10 text-destructive"><CircleAlert className="size-5" /></span>
            <p role="alert" className="max-w-md text-sm break-words">{writeError}</p>
            <p className="max-w-md text-xs text-muted-foreground">The job is saved in your list.</p>
          </div>
          {message && <p role="alert" className="text-sm text-destructive">{message}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>Close</Button>
            <Button onClick={() => void writeAgain()} disabled={busy !== null || !ai.model}>
              {busy === "writing" ? <Spinner /> : <RefreshCw className="size-4" />}Try again
            </Button>
          </DialogFooter>
        </>
      )}

      {phase === "late" && (
        <>
          <div className="flex flex-col items-center gap-3 py-6 text-center">
            <p className="max-w-md text-sm">This is taking longer than expected. The email will be on Review drafts as soon as it is written.</p>
          </div>
          <DialogFooter>
            <Button variant="outline" asChild><Link href="/campaigns/jobs/prepared">Open Review drafts</Link></Button>
            <Button onClick={() => { setSlow(false); setAttempt((count) => count + 1); setPhase("writing") }}>Keep waiting</Button>
          </DialogFooter>
        </>
      )}

      {phase === "review" && mail && (
        <>
          <div className="space-y-4">
            {/* The job stores several addresses but gets one email: the person picks who gets it. */}
            {mail.choices.length > 1 && (
              <RecipientPicker
                choices={mail.choices}
                value={mail.to}
                emailed={mail.emailed}
                disabled={busy !== null}
                saveLabel="Save for later"
                onChange={(to) => setMail({ ...mail, to })}
              />
            )}
            <label className="block space-y-1.5 text-sm font-medium">
              Subject
              <Input value={mail.subject} onChange={(event) => setMail({ ...mail, subject: event.target.value })} placeholder="Subject line" />
            </label>
            <label className="block space-y-1.5 text-sm font-medium">
              Message
              <Textarea value={mail.body} onChange={(event) => setMail({ ...mail, body: event.target.value })} className="max-h-[40dvh] min-h-56 overflow-y-auto leading-6" />
            </label>
            <AttachmentPicker value={mail.attachment} resumeName={resumeName} onChange={(attachment) => setMail({ ...mail, attachment })} saveLabel="Save for later" />

            {(held || message) && (
              <div ref={note} className="scroll-mb-24 space-y-3">
                {held && (
                  <div role="alert" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-900 dark:text-amber-200">
                    <p className="min-w-0 flex-1 basis-56">Not sent yet: {held}</p>
                    {canSendAnyway(held) && (
                      <Button type="button" variant="outline" size="sm" aria-haspopup="dialog" disabled={busy !== null} onClick={() => setConfirm("anyway")}>
                        <Send className="size-3.5" />Send anyway
                      </Button>
                    )}
                  </div>
                )}
                {message && <p role="alert" className="text-sm text-destructive">{message}</p>}
              </div>
            )}
          </div>
          <DialogFooter className={cn(STICKY_FOOTER, "sm:justify-between")}>
            <Button variant="ghost" disabled={busy !== null || !ai.model} onClick={() => (edited ? setConfirm("rewrite") : void writeAgain())}>
              <RefreshCw className="size-4" />Write again
            </Button>
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <Button variant="outline" disabled={busy !== null || !mail.subject.trim() || !mail.body.trim()} onClick={() => void saveForLater()}>
                <Save className="size-4" />{busy === "saving" ? "Saving…" : "Save for later"}
              </Button>
              <Button disabled={!canSend} onClick={() => void send()} title={attachmentMissing ? "Upload your resume, or pick another attachment" : undefined}>
                {busy === "sending" ? <Spinner /> : <Send className="size-4" />}
                {busy === "sending" ? "Sending…" : "Send"}
              </Button>
            </div>
          </DialogFooter>
        </>
      )}

      {phase === "done" && (
        <>
          <div className="flex flex-col items-center gap-3 py-6 text-center">
            <span className="flex size-11 items-center justify-center rounded-full bg-primary/10 text-primary"><MailCheck className="size-5" /></span>
            <p className="font-medium">{minutes > 1 ? `It goes out in about ${minutes} minutes` : "It is on its way"}</p>
            <p className="max-w-md text-sm text-muted-foreground">
              It is sent from your Gmail, in its turn with your other emails (about {TYPICAL_GAP_MINUTES} minutes apart), so your account is not flagged as spam. Its job shows In progress, then Sent, in the table. Stop sending cancels it.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={startOver}><Plus className="size-4" />Add another job</Button>
            <Button onClick={onClose}>Done</Button>
          </DialogFooter>
        </>
      )}

      <AlertDialog open={confirm === "anyway"} onOpenChange={(next) => !next && busy === null && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Send this email anyway?</AlertDialogTitle>
            <AlertDialogDescription>
              {held} Writing to the same address or company again can look like spam, and if they report it, Gmail may start filing your emails as spam.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <p className="rounded-lg bg-muted/60 p-3 text-sm text-muted-foreground">
            It goes out in its turn, about {TYPICAL_GAP_MINUTES} minutes after the last email. Your Never email list still applies.
          </p>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy !== null}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={busy !== null} onClick={(event) => { event.preventDefault(); void send(true) }}>
              {busy === "sending" ? "Queueing…" : "Send anyway"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirm === "rewrite"} onOpenChange={(next) => !next && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Write the email again?</AlertDialogTitle>
            <AlertDialogDescription>The AI writes a new email, and the changes you made to this one are lost.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep my changes</AlertDialogCancel>
            <AlertDialogAction onClick={() => void writeAgain()}>Write again</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

/** When several addresses were given: there is one email, and the person picks which of them it goes to when they read it. */
function OthersNote({ others }: { others: number }) {
  if (!others) return null
  return (
    <p className="max-w-md text-xs text-muted-foreground">
      You gave {others + 1} addresses. One email is written, and you pick which address it goes to when you read it.
    </p>
  )
}

/** A label with its field, a hint, and the problem with it. */
function FormRow({ id, label, optional, hint, error, aside, children }: {
  id: string
  label: string
  optional?: boolean
  hint?: string
  error?: string
  aside?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
          {optional && <span className="ml-1 font-normal text-muted-foreground">(optional)</span>}
        </label>
        {aside}
      </div>
      {children}
      {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  )
}
