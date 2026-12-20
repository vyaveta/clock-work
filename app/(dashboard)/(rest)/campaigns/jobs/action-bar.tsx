"use client"

import { useEffect, useState } from "react"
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { canContact } from "@/features/campaigns/job-rules"
import type { CampaignProfile } from "@/features/campaigns/profile"
import { describeRun, SEND_LIMITS, TYPICAL_GAP_MINUTES } from "@/features/campaigns/send-limits"
import type { CampaignCredential, CampaignJob } from "@/features/campaigns/types"
import { EmailSettingsDialog } from "./email-settings"

type Provider = "gemini" | "groq"
type Model = { id: string; displayName: string }

const PROVIDERS: Record<Provider, string> = { gemini: "Gemini", groq: "Groq" }
// A select item can't have an empty value, so the server's own key is named.
const SERVER_KEY = "server"

// Last model used per provider, else a capable general model, else the first listed.
const pickModel = (provider: Provider, models: Model[]) => {
  const saved = typeof window === "undefined" ? null : localStorage.getItem(`campaign-model-${provider}`)
  const preferred = provider === "groq" ? /gpt-oss-120b|llama.*70b/ : /gemini-\d.*flash$/
  return (models.find((option) => option.id === saved) ?? models.find((option) => preferred.test(option.id)) ?? models[0])?.id ?? ""
}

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
  const [provider, setProvider] = useState<Provider>(credentials[0]?.type === "GROQ" ? "groq" : "gemini")
  const options = credentials.filter((credential) => credential.type === provider.toUpperCase())
  const [credentialId, setCredentialId] = useState(options[0]?.id ?? "")
  const [loaded, setLoaded] = useState<{ key: string; models: Model[]; error: string } | null>(null)
  const [picked, setPicked] = useState<{ key: string; id: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirmSend, setConfirmSend] = useState(false)
  const [settings, setSettings] = useState<"details" | "instructions" | null>(null)

  // Ticked jobs that can't be emailed (no address found, or already emailed) can still be deleted.
  const emailable = jobs.filter(canContact)
  const emails = emailable.reduce((total, job) => total + job.contacts.filter((contact) => contact.status !== "sent").length, 0)

  // Models come from the chosen key; an empty credential uses the server key. What was loaded is kept with the
  // key it was loaded for, so after a change the old list is not shown while the new one is on its way.
  const key = `${provider}:${credentialId}`
  useEffect(() => {
    const controller = new AbortController()
    const query = credentialId ? `?credentialId=${encodeURIComponent(credentialId)}` : ""
    fetch(`/api/${provider}/models${query}`, { signal: controller.signal })
      .then(async (response) => {
        const result = await response.json() as { models?: Model[]; error?: string }
        if (!response.ok) throw new Error(result.error || "Could not load models.")
        setLoaded({ key, models: result.models ?? [], error: "" })
      })
      .catch((error: unknown) => {
        if (error instanceof Error && error.name !== "AbortError") setLoaded({ key, models: [], error: error.message })
      })
    return () => controller.abort()
  }, [provider, credentialId, key])
  const current = loaded?.key === key ? loaded : null
  const models = current?.models ?? []
  const modelError = current?.error ?? ""
  // The model the person chose for this key if it is still listed, else the remembered or a capable default.
  const model = picked?.key === key && models.some((option) => option.id === picked.id) ? picked.id : pickModel(provider, models)

  const switchProvider = (next: Provider) => {
    setProvider(next)
    setCredentialId(credentials.find((credential) => credential.type === next.toUpperCase())?.id ?? "")
  }

  const queue = async (mode: "prepare" | "send") => {
    setBusy(true)
    localStorage.setItem(`campaign-model-${provider}`, model)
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
  const modelName = models.find((option) => option.id === model)?.displayName
  const aiSummary = modelName ?? (modelError ? "Choose a key" : "Loading models…")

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
              <div className="space-y-1.5">
                <p className="text-sm font-medium">Provider</p>
                <ToggleGroup
                  type="single"
                  variant="outline"
                  size="sm"
                  spacing={0}
                  className="w-full"
                  value={provider}
                  onValueChange={(value) => value && switchProvider(value as Provider)}
                  aria-label="AI provider"
                >
                  {(Object.keys(PROVIDERS) as Provider[]).map((id) => (
                    <ToggleGroupItem key={id} value={id} className="flex-1">{PROVIDERS[id]}</ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="campaign-ai-key" className="text-sm font-medium">API key</label>
                <Select value={credentialId || SERVER_KEY} onValueChange={(value) => setCredentialId(value === SERVER_KEY ? "" : value)}>
                  <SelectTrigger id="campaign-ai-key" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent position="popper" className="max-w-[min(24rem,calc(100vw-2rem))]">
                    {options.map((credential) => <SelectItem key={credential.id} value={credential.id}>{credential.name}</SelectItem>)}
                    <SelectItem value={SERVER_KEY}>App key (server)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="campaign-ai-model" className="text-sm font-medium">Model</label>
                <Select value={model || undefined} onValueChange={(id) => setPicked({ key, id })} disabled={!models.length}>
                  <SelectTrigger id="campaign-ai-model" className="w-full">
                    <SelectValue placeholder={modelError ? "Models unavailable" : "Loading models…"} />
                  </SelectTrigger>
                  <SelectContent position="popper" className="max-w-[min(24rem,calc(100vw-2rem))]">
                    {models.map((option) => <SelectItem key={option.id} value={option.id}>{option.displayName}</SelectItem>)}
                  </SelectContent>
                </Select>
                {modelError && <p className="text-xs text-destructive">{modelError}</p>}
              </div>
              <p className="text-xs text-muted-foreground">The model is remembered for next time.</p>
            </PopoverContent>
          </Popover>

          <Button size="sm" variant="ghost" onClick={() => setSettings(profile.name ? "instructions" : "details")}>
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
          <Button size="sm" className="flex-1 sm:flex-none" disabled={!ready || !hasResume} title={hasResume ? undefined : "Upload your resume first"} onClick={() => setConfirmSend(true)}>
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
            At most {SEND_LIMITS.perCompany} per company in {SEND_LIMITS.companyDays} days, and addresses you already emailed are skipped.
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
