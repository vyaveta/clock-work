"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowUpRight, Pencil, Search, Send, Sparkles, X } from "lucide-react"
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
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { cn } from "@/lib/utils"
import type { CampaignCredential, CampaignJob, ContactStatus, JobStage } from "@/features/campaigns/types"
import type { CampaignProfile } from "@/features/campaigns/profile"
import { EmailSettingsDialog } from "./email-settings"

const STAGES: Record<JobStage, { label: string; className: string }> = {
  new: { label: "Checking email", className: "bg-muted text-muted-foreground" },
  no_contact: { label: "No email found", className: "bg-muted text-muted-foreground" },
  ready: { label: "Ready", className: "bg-teal-600/10 text-teal-800 dark:text-teal-300" },
  drafted: { label: "Draft ready", className: "bg-amber-500/12 text-amber-800 dark:text-amber-300" },
  working: { label: "In progress", className: "bg-stone-500/10 text-stone-700 dark:text-stone-300" },
  sent: { label: "Sent", className: "bg-primary/12 text-primary" },
  failed: { label: "Failed", className: "bg-destructive/10 text-destructive" },
}

// Filter tabs; empty ones are hidden except the first two.
const TABS: { id: string; label: string; stages?: JobStage[] }[] = [
  { id: "all", label: "All" },
  { id: "ready", label: "Ready to contact", stages: ["ready"] },
  { id: "drafted", label: "Drafts", stages: ["drafted"] },
  { id: "working", label: "In progress", stages: ["working"] },
  { id: "sent", label: "Sent", stages: ["sent"] },
  { id: "failed", label: "Failed", stages: ["failed"] },
  { id: "no_contact", label: "No email", stages: ["new", "no_contact"] },
]

const CONTACT_DOT: Record<ContactStatus, string> = {
  new: "bg-teal-600",
  queued: "bg-stone-400",
  sending: "bg-stone-400",
  drafted: "bg-amber-500",
  sent: "bg-primary",
  failed: "bg-destructive",
}

/** A job can be queued unless it is finished or already being worked on. */
const canSelect = (job: CampaignJob) => job.contacts.length > 0 && job.stage !== "sent" && job.stage !== "working"

// A fixed locale and time zone render the same on the server and in the browser.
const shortDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })

type Model = { id: string; displayName: string }

// Last model used per provider, else a capable general model, else the first listed.
const pickModel = (provider: string, models: Model[]) => {
  const saved = typeof window === "undefined" ? null : localStorage.getItem(`campaign-model-${provider}`)
  const preferred = provider === "groq" ? /gpt-oss-120b|llama.*70b/ : /gemini-\d.*flash$/
  return (models.find((option) => option.id === saved) ?? models.find((option) => preferred.test(option.id)) ?? models[0])?.id ?? ""
}

export function CampaignBoard({ jobs, credentials, hasResume, profile }: { jobs: CampaignJob[]; credentials: CampaignCredential[]; hasResume: boolean; profile: CampaignProfile }) {
  const router = useRouter()
  const [tab, setTab] = useState("all")
  const [query, setQuery] = useState("")
  const [source, setSource] = useState("all")
  const [sort, setSort] = useState<"found" | "posted">("found")
  const [selected, setSelected] = useState<Set<string>>(new Set())

  const sources = useMemo(() => [...new Set(jobs.map((job) => job.source))].sort(), [jobs])
  const tabCounts = useMemo(() => Object.fromEntries(TABS.map((item) => [
    item.id, item.stages ? jobs.filter((job) => item.stages!.includes(job.stage)).length : jobs.length,
  ])), [jobs])

  const visible = useMemo(() => {
    const stages = TABS.find((item) => item.id === tab)?.stages
    const needle = query.trim().toLowerCase()
    return jobs
      .filter((job) => !stages || stages.includes(job.stage))
      .filter((job) => source === "all" || job.source === source)
      .filter((job) => !needle || [job.title, job.company, job.location, ...job.contacts.map((contact) => contact.email)].join(" ").toLowerCase().includes(needle))
      .sort((a, b) => sort === "posted"
        ? (b.postedAt ?? "").localeCompare(a.postedAt ?? "")
        : b.foundAt.localeCompare(a.foundAt))
  }, [jobs, tab, query, source, sort])

  // Refresh while emails are being written or sent, so stages move on their own.
  const working = tabCounts.working > 0
  useEffect(() => {
    if (!working) return
    const timer = setInterval(() => router.refresh(), 5000)
    return () => clearInterval(timer)
  }, [working, router])

  const selectable = visible.filter(canSelect)
  const allVisibleSelected = selectable.length > 0 && selectable.every((job) => selected.has(job.id))
  const toggle = (id: string, on: boolean) => setSelected((current) => {
    const next = new Set(current)
    if (on) next.add(id)
    else next.delete(id)
    return next
  })
  const toggleVisible = (on: boolean) => setSelected((current) => {
    const next = new Set(current)
    for (const job of selectable) {
      if (on) next.add(job.id)
      else next.delete(job.id)
    }
    return next
  })

  return (
    <section className="rounded-xl border bg-card">
      <div className="flex flex-wrap gap-1 border-b px-3 pt-3">
        {TABS.filter((item, index) => index < 2 || tabCounts[item.id] > 0).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={cn(
              "-mb-px inline-flex items-center gap-2 border-b-2 px-3 pb-2.5 text-sm transition-colors",
              tab === item.id ? "border-primary font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {item.label}
            <span className="rounded-full bg-muted px-1.5 text-xs tabular-nums">{tabCounts[item.id]}</span>
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-2 p-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="absolute top-2.5 left-3 size-4 text-muted-foreground" />
          <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search role, company, location or email" className="pl-9" />
        </div>
        <NativeSelect aria-label="Job board" value={source} onChange={(event) => setSource(event.target.value)}>
          <NativeSelectOption value="all">All job boards</NativeSelectOption>
          {sources.map((name) => <NativeSelectOption key={name} value={name}>{name}</NativeSelectOption>)}
        </NativeSelect>
        <NativeSelect aria-label="Sort" value={sort} onChange={(event) => setSort(event.target.value as "found" | "posted")}>
          <NativeSelectOption value="found">Newest found</NativeSelectOption>
          <NativeSelectOption value="posted">Newest posted</NativeSelectOption>
        </NativeSelect>
      </div>

      {visible.length ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10 pl-4">
                <input
                  type="checkbox"
                  aria-label="Select all jobs that can be contacted"
                  className="size-4 accent-primary"
                  disabled={!selectable.length}
                  checked={allVisibleSelected}
                  onChange={(event) => toggleVisible(event.target.checked)}
                />
              </TableHead>
              <TableHead>Job</TableHead>
              <TableHead className="hidden md:table-cell">Location</TableHead>
              <TableHead>HR contact</TableHead>
              <TableHead>Stage</TableHead>
              <TableHead className="hidden pr-4 text-right lg:table-cell">Found</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.map((job) => (
              <TableRow key={job.id} data-state={selected.has(job.id) ? "selected" : undefined}>
                <TableCell className="pl-4">
                  <input
                    type="checkbox"
                    aria-label={`Select ${job.title}`}
                    className="size-4 accent-primary disabled:opacity-30"
                    disabled={!canSelect(job)}
                    checked={selected.has(job.id)}
                    onChange={(event) => toggle(job.id, event.target.checked)}
                  />
                </TableCell>
                <TableCell className="max-w-80 whitespace-normal">
                  <a href={job.url} target="_blank" rel="noreferrer" className="font-medium hover:underline">
                    {job.title}<ArrowUpRight className="ml-0.5 inline size-3 text-muted-foreground" />
                  </a>
                  <p className="text-xs text-muted-foreground">
                    {job.company} · {job.source}{job.postedAt ? ` · posted ${job.postedAt}` : ""}
                  </p>
                </TableCell>
                <TableCell className="hidden max-w-48 truncate text-sm text-muted-foreground md:table-cell">{job.location}</TableCell>
                <TableCell className="whitespace-normal">
                  {job.contacts.length ? (
                    <ul className="space-y-0.5">
                      {job.contacts.map((contact) => (
                        <li key={contact.email} className="flex items-center gap-1.5 text-sm" title={contact.error ?? contact.status}>
                          <span className={cn("size-1.5 shrink-0 rounded-full", CONTACT_DOT[contact.status])} />
                          <span className="break-all">{contact.email}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <span className="text-xs text-muted-foreground">—</span>
                  )}
                  {job.contacts.find((contact) => contact.error) && (
                    <p className="mt-1 text-xs text-destructive">{job.contacts.find((contact) => contact.error)?.error}</p>
                  )}
                </TableCell>
                <TableCell>
                  <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap", STAGES[job.stage].className)}>
                    {STAGES[job.stage].label}
                  </span>
                </TableCell>
                <TableCell className="hidden pr-4 text-right text-xs text-muted-foreground lg:table-cell">{shortDate.format(new Date(job.foundAt))}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <div className="px-6 py-14 text-center">
          <p className="font-medium">{jobs.length ? "No jobs match" : "No jobs yet"}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {jobs.length ? "Try another tab or a shorter search." : "Run a workflow with a Job Search node set to MongoDB, then come back."}
          </p>
        </div>
      )}

      {selected.size > 0 && (
        <ActionBar
          jobs={jobs.filter((job) => selected.has(job.id))}
          credentials={credentials}
          hasResume={hasResume}
          profile={profile}
          onClear={() => setSelected(new Set())}
          onQueued={() => { setSelected(new Set()); router.refresh() }}
        />
      )}
    </section>
  )
}

/** Sticky bar for the selection: choose the AI, then draft or send. */
function ActionBar({ jobs, credentials, hasResume, profile, onClear, onQueued }: {
  jobs: CampaignJob[]
  credentials: CampaignCredential[]
  hasResume: boolean
  profile: CampaignProfile
  onClear: () => void
  onQueued: () => void
}) {
  const [provider, setProvider] = useState<"gemini" | "groq">(credentials[0]?.type === "GROQ" ? "groq" : "gemini")
  const options = credentials.filter((credential) => credential.type === provider.toUpperCase())
  const [credentialId, setCredentialId] = useState(options[0]?.id ?? "")
  const [models, setModels] = useState<Model[]>([])
  const [model, setModel] = useState("")
  const [modelError, setModelError] = useState("")
  const [busy, setBusy] = useState(false)
  const [confirmSend, setConfirmSend] = useState(false)
  const [settings, setSettings] = useState<"details" | "instructions" | null>(null)
  const emails = jobs.reduce((total, job) => total + job.contacts.filter((contact) => contact.status !== "sent").length, 0)

  // Models come from the chosen key; an empty credential uses the server key.
  useEffect(() => {
    const controller = new AbortController()
    setModels([])
    setModel("")
    setModelError("")
    const query = credentialId ? `?credentialId=${encodeURIComponent(credentialId)}` : ""
    fetch(`/api/${provider}/models${query}`, { signal: controller.signal })
      .then(async (response) => {
        const result = await response.json() as { models?: Model[]; error?: string }
        if (!response.ok) throw new Error(result.error || "Could not load models.")
        setModels(result.models ?? [])
        setModel(pickModel(provider, result.models ?? []))
      })
      .catch((error: unknown) => {
        if (error instanceof Error && error.name !== "AbortError") setModelError(error.message)
      })
    return () => controller.abort()
  }, [provider, credentialId])

  const switchProvider = (next: "gemini" | "groq") => {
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
        body: JSON.stringify({ jobIds: jobs.map((job) => job.id), provider, model, mode, credentialId }),
      })
      const result = await response.json() as { queued?: number; skipped?: number; error?: string }
      if (!response.ok) throw new Error(result.error || "Could not queue the emails.")
      const skipped = result.skipped ? ` ${result.skipped} skipped: already emailed.` : ""
      toast.success(`${mode === "send" ? "Writing and sending" : "Writing drafts for"} ${result.queued} email${result.queued === 1 ? "" : "s"}.${skipped}`)
      onQueued()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not queue the emails.")
    } finally {
      setBusy(false)
      setConfirmSend(false)
    }
  }

  // Drafts need a name for the signature; the button below opens the form.
  const ready = !busy && Boolean(model) && Boolean(profile.name)

  return (
    <div className="sticky bottom-4 z-10 mx-3 mb-3 flex flex-wrap items-center gap-2 rounded-xl border bg-background/95 p-3 shadow-lg backdrop-blur">
      <div className="mr-auto flex items-center gap-2">
        <Button variant="ghost" size="icon" className="size-8" aria-label="Clear selection" onClick={onClear}><X className="size-4" /></Button>
        <p className="text-sm">
          <span className="font-medium">{jobs.length} job{jobs.length === 1 ? "" : "s"}</span>
          <span className="text-muted-foreground"> · {emails} email{emails === 1 ? "" : "s"}</span>
        </p>
      </div>

      <NativeSelect aria-label="AI provider" size="sm" value={provider} onChange={(event) => switchProvider(event.target.value as "gemini" | "groq")}>
        <NativeSelectOption value="gemini">Gemini</NativeSelectOption>
        <NativeSelectOption value="groq">Groq</NativeSelectOption>
      </NativeSelect>
      <NativeSelect aria-label="AI key" size="sm" value={credentialId} onChange={(event) => setCredentialId(event.target.value)}>
        {options.map((credential) => <NativeSelectOption key={credential.id} value={credential.id}>{credential.name}</NativeSelectOption>)}
        <NativeSelectOption value="">App key (server)</NativeSelectOption>
      </NativeSelect>
      <NativeSelect aria-label="Model" size="sm" className="max-w-56" value={model} onChange={(event) => setModel(event.target.value)} disabled={!models.length}>
        {!models.length && <NativeSelectOption value="">{modelError ? "Models unavailable" : "Loading models…"}</NativeSelectOption>}
        {models.map((option) => <NativeSelectOption key={option.id} value={option.id}>{option.displayName}</NativeSelectOption>)}
      </NativeSelect>

      <Button size="sm" variant="ghost" onClick={() => setSettings(profile.name ? "instructions" : "details")}>
        <Pencil className="size-4" />{profile.name ? "Instructions" : "Add your name"}
      </Button>
      <Button size="sm" variant="outline" disabled={!ready} onClick={() => void queue("prepare")}>
        <Sparkles className="size-4" />Write drafts
      </Button>
      <Button size="sm" disabled={!ready || !hasResume} title={hasResume ? undefined : "Upload your resume first"} onClick={() => setConfirmSend(true)}>
        <Send className="size-4" />Write & send
      </Button>
      <EmailSettingsDialog profile={profile} open={settings !== null} onOpenChange={(open) => !open && setSettings(null)} focus={settings ?? "details"} />
      {modelError && <p className="w-full text-xs text-destructive">{modelError} <Link href="/credentials/new" className="underline">Add a key</Link></p>}

      <AlertDialog open={confirmSend} onOpenChange={setConfirmSend}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Send {emails} email{emails === 1 ? "" : "s"} now?</AlertDialogTitle>
            <AlertDialogDescription>
              The AI writes each email and sends it from your Gmail straight away, with your resume attached. You will not
              review them first. Addresses you already emailed are skipped. To check the wording first, use Write drafts.
            </AlertDialogDescription>
          </AlertDialogHeader>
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
