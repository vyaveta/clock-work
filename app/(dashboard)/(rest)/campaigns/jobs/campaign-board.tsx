"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowUpRight, ChevronLeft, ChevronRight, Pencil, Search, Send, Sparkles, X } from "lucide-react"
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
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { cn } from "@/lib/utils"
import type { CampaignCredential, CampaignJob, ContactStatus, JobStage } from "@/features/campaigns/types"
import type { CampaignProfile } from "@/features/campaigns/profile"
import { SEND_LIMITS, TYPICAL_GAP_MINUTES } from "@/features/campaigns/send-limits"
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
const number = new Intl.NumberFormat("en-US")

const PAGE_SIZES = [25, 50, 100]

/**
 * Page buttons to show: the first and last page, the current one and its neighbours.
 * `null` marks a gap; a gap of a single page shows that page instead.
 */
function pageButtons(page: number, count: number) {
  const pages = [...new Set([1, page - 1, page, page + 1, count])].filter((n) => n >= 1 && n <= count).sort((a, b) => a - b)
  const buttons: (number | null)[] = []
  for (const n of pages) {
    const previous = buttons.at(-1)
    if (typeof previous === "number" && n - previous === 2) buttons.push(previous + 1)
    else if (typeof previous === "number" && n - previous > 2) buttons.push(null)
    buttons.push(n)
  }
  return buttons
}

// Honours both the app's "Reduce motion" setting and the system one.
const reduceMotion = () =>
  document.documentElement.dataset.motion === "reduce" || window.matchMedia("(prefers-reduced-motion: reduce)").matches

type Model = { id: string; displayName: string }

// Last model used per provider, else a capable general model, else the first listed.
const pickModel = (provider: string, models: Model[]) => {
  const saved = typeof window === "undefined" ? null : localStorage.getItem(`campaign-model-${provider}`)
  const preferred = provider === "groq" ? /gpt-oss-120b|llama.*70b/ : /gemini-\d.*flash$/
  return (models.find((option) => option.id === saved) ?? models.find((option) => preferred.test(option.id)) ?? models[0])?.id ?? ""
}

export function CampaignBoard({ jobs, credentials, hasResume, profile, sendsLeft }: { jobs: CampaignJob[]; credentials: CampaignCredential[]; hasResume: boolean; profile: CampaignProfile; sendsLeft: number }) {
  const router = useRouter()
  const [tab, setTab] = useState("all")
  const [query, setQuery] = useState("")
  const [source, setSource] = useState("all")
  const [sort, setSort] = useState<"found" | "posted">("found")
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(PAGE_SIZES[0])
  const sectionRef = useRef<HTMLElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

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

  // The page is clamped rather than reset, so a background refresh that shortens the list keeps you near where you were.
  const pageCount = Math.max(1, Math.ceil(visible.length / pageSize))
  const currentPage = Math.min(page, pageCount)
  const first = (currentPage - 1) * pageSize
  const pageJobs = visible.slice(first, first + pageSize)

  /** Every page opens at the top of the table: the list scrolls back up, and so does the page if the table's top is out of view. */
  const showTop = () => {
    listRef.current?.scrollTo({ top: 0 })
    const section = sectionRef.current
    if (section && section.getBoundingClientRect().top < 0) {
      section.scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth", block: "start" })
    }
  }
  const goToPage = (next: number) => {
    setPage(next)
    showTop()
  }
  // A new tab, search, board or order starts again on page 1.
  const refilter = () => {
    setPage(1)
    listRef.current?.scrollTo({ top: 0 })
  }
  const changePageSize = (size: number) => {
    // Stay on the page that holds the first job shown now.
    setPage(Math.floor(first / size) + 1)
    setPageSize(size)
    showTop()
  }

  const selectable = visible.filter(canSelect)
  const pageSelectable = pageJobs.filter(canSelect)
  const pageSelected = pageSelectable.length > 0 && pageSelectable.every((job) => selected.has(job.id))
  const somePageSelected = pageSelectable.some((job) => selected.has(job.id))
  const allSelected = selectable.length > 0 && selectable.every((job) => selected.has(job.id))
  const toggle = (id: string, on: boolean) => setSelected((current) => {
    const next = new Set(current)
    if (on) next.add(id)
    else next.delete(id)
    return next
  })
  const toggleJobs = (list: CampaignJob[], on: boolean) => setSelected((current) => {
    const next = new Set(current)
    for (const job of list) {
      if (on) next.add(job.id)
      else next.delete(job.id)
    }
    return next
  })

  return (
    <section ref={sectionRef} id="jobs" className="scroll-mt-4 rounded-xl border bg-card">
      <div className="flex flex-wrap gap-1 border-b px-3 pt-3">
        {TABS.filter((item, index) => index < 2 || tabCounts[item.id] > 0).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => { setTab(item.id); refilter() }}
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
          <Input value={query} onChange={(event) => { setQuery(event.target.value); refilter() }} placeholder="Search role, company, location or email" className="pl-9" />
        </div>
        <NativeSelect aria-label="Job board" value={source} onChange={(event) => { setSource(event.target.value); refilter() }}>
          <NativeSelectOption value="all">All job boards</NativeSelectOption>
          {sources.map((name) => <NativeSelectOption key={name} value={name}>{name}</NativeSelectOption>)}
        </NativeSelect>
        <NativeSelect aria-label="Sort" value={sort} onChange={(event) => { setSort(event.target.value as "found" | "posted"); refilter() }}>
          <NativeSelectOption value="found">Newest found</NativeSelectOption>
          <NativeSelectOption value="posted">Newest posted</NativeSelectOption>
        </NativeSelect>
      </div>

      {/* After a whole page is ticked, offer the rest of the list too, as mail apps do. */}
      {pageSelected && selectable.length > pageSelectable.length && (
        <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 border-t bg-primary/5 px-4 py-2 text-center text-sm">
          {allSelected ? (
            <>
              <span>All {number.format(selectable.length)} jobs you can contact are selected.</span>
              <button type="button" className="font-medium text-primary hover:underline" onClick={() => setSelected(new Set())}>Clear selection</button>
            </>
          ) : (
            <>
              <span>The {number.format(pageSelectable.length)} jobs you can contact on this page are selected.</span>
              <button type="button" className="font-medium text-primary hover:underline" onClick={() => toggleJobs(selectable, true)}>
                Select all {number.format(selectable.length)}
              </button>
            </>
          )}
        </div>
      )}

      {visible.length ? (
        // The list scrolls inside the card on wider screens, under a header that stays put;
        // the page controls below it stay in reach.
        <div ref={listRef} className="relative w-full overflow-auto border-t md:max-h-[max(24rem,calc(100dvh-18rem))]">
          <table className="w-full caption-bottom text-sm">
            <TableHeader className="sticky top-0 z-[1] bg-card shadow-[inset_0_-1px_0_var(--border)] [&_tr]:border-b-0">
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-10 pl-4">
                  <input
                    type="checkbox"
                    aria-label="Select the jobs on this page that can be contacted"
                    className="size-4 accent-primary"
                    disabled={!pageSelectable.length}
                    checked={pageSelected}
                    ref={(element) => { if (element) element.indeterminate = somePageSelected && !pageSelected }}
                    onChange={(event) => toggleJobs(pageSelectable, event.target.checked)}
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
              {pageJobs.map((job) => (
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
          </table>
        </div>
      ) : (
        <div className="px-6 py-14 text-center">
          <p className="font-medium">{jobs.length ? "No jobs match" : "No jobs yet"}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {jobs.length ? "Try another tab or a shorter search." : "Run a workflow with a Job Search node set to MongoDB, then come back."}
          </p>
        </div>
      )}

      {visible.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t px-4 py-2.5 text-sm">
          <p className="text-muted-foreground tabular-nums" aria-live="polite">
            {number.format(first + 1)}–{number.format(first + pageJobs.length)} of {number.format(visible.length)} job{visible.length === 1 ? "" : "s"}
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {visible.length > PAGE_SIZES[0] && (
              <label className="flex items-center gap-2 text-muted-foreground">
                Per page
                <NativeSelect size="sm" value={pageSize} onChange={(event) => changePageSize(Number(event.target.value))}>
                  {PAGE_SIZES.map((size) => <NativeSelectOption key={size} value={size}>{size}</NativeSelectOption>)}
                </NativeSelect>
              </label>
            )}
            {pageCount > 1 && (
              <nav aria-label="Job pages" className="flex items-center gap-1">
                <Button variant="ghost" size="icon" className="size-8" aria-label="Previous page" disabled={currentPage === 1} onClick={() => goToPage(currentPage - 1)}>
                  <ChevronLeft className="size-4" />
                </Button>
                {pageButtons(currentPage, pageCount).map((n, index) => n === null ? (
                  <span key={`gap-${index}`} className="w-6 text-center text-muted-foreground" aria-hidden>…</span>
                ) : (
                  <Button
                    key={n}
                    variant={n === currentPage ? "outline" : "ghost"}
                    size="sm"
                    className={cn("h-8 min-w-8 px-2 tabular-nums", n === currentPage && "pointer-events-none font-semibold")}
                    aria-label={`Page ${n}`}
                    aria-current={n === currentPage ? "page" : undefined}
                    onClick={() => goToPage(n)}
                  >
                    {n}
                  </Button>
                ))}
                <Button variant="ghost" size="icon" className="size-8" aria-label="Next page" disabled={currentPage === pageCount} onClick={() => goToPage(currentPage + 1)}>
                  <ChevronRight className="size-4" />
                </Button>
              </nav>
            )}
          </div>
        </div>
      )}

      {selected.size > 0 && (
        <ActionBar
          jobs={jobs.filter((job) => selected.has(job.id))}
          credentials={credentials}
          hasResume={hasResume}
          profile={profile}
          sendsLeft={sendsLeft}
          onClear={() => setSelected(new Set())}
          onQueued={() => { setSelected(new Set()); router.refresh() }}
        />
      )}
    </section>
  )
}

/** Sticky bar for the selection: choose the AI, then draft or send. */
function ActionBar({ jobs, credentials, hasResume, profile, sendsLeft, onClear, onQueued }: {
  jobs: CampaignJob[]
  credentials: CampaignCredential[]
  hasResume: boolean
  profile: CampaignProfile
  sendsLeft: number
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
      const result = await response.json() as { queued?: number; skipped?: number; heldSummary?: string; minutes?: number; error?: string }
      if (!response.ok) throw new Error(result.error || "Could not queue the emails.")
      const left = [result.skipped ? `${result.skipped} already emailed` : "", result.heldSummary].filter(Boolean).join(", ")
      const leftOut = left ? ` Left out: ${left}.` : ""
      const spread = result.minutes && result.minutes > 1 ? ` The last one goes out in about ${result.minutes} min.` : ""
      if (result.queued) toast.success(`${mode === "send" ? "Writing and sending" : "Writing drafts for"} ${result.queued} email${result.queued === 1 ? "" : "s"}.${spread}${leftOut}`)
      else toast.warning(`Nothing to ${mode === "send" ? "send" : "write"}.${leftOut}`)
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
            <AlertDialogTitle>Write and send {emails} email{emails === 1 ? "" : "s"}?</AlertDialogTitle>
            <AlertDialogDescription>
              The AI writes each email and sends it from your Gmail with your resume attached, one at a time, about{" "}
              {TYPICAL_GAP_MINUTES} minutes apart. You will not review them first. To check the wording first, use Write drafts.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {/* What the spam protection will leave out, before the user commits. */}
          <p className="rounded-lg bg-muted/60 p-3 text-sm text-muted-foreground">
            {emails > sendsLeft && (
              <span className="mb-1 block font-medium text-foreground">
                {sendsLeft ? `Only ${sendsLeft} can go today. The rest are left for another day.` : "Today's limit is used up, so nothing will be sent."}
              </span>
            )}
            {sendsLeft} of {SEND_LIMITS.perDay} left for today. At most {SEND_LIMITS.perCompany} per company in {SEND_LIMITS.companyDays} days,
            and addresses you already emailed are skipped.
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
