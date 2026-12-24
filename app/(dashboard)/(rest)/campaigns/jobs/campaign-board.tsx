"use client"

import { useEffect, useMemo, useRef, useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowUpRight, ChevronLeft, ChevronRight, Search, Trash2 } from "lucide-react"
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
import { jobCount } from "@/features/campaigns/job-cleanup"
import { canSelect } from "@/features/campaigns/job-rules"
import { MANUAL_LABEL, MANUAL_SOURCE } from "@/features/campaigns/manual-job"
import { OUTCOME_LABEL } from "@/features/campaigns/replies"
import type { CampaignCredential, CampaignJob, ContactStatus, JobMail, JobStage } from "@/features/campaigns/types"
import type { CampaignProfile } from "@/features/campaigns/profile"
import { ActionBar } from "./action-bar"
import { CleanupDialog } from "./cleanup-dialog"
import { deleteJobsById, restoreDeleted, type DeleteResult } from "./jobs-api"
import { OUTCOME_CLASS, ReplyDialog, type SentEmail } from "./reply-dialog"

const STAGES: Record<JobStage, { label: string; className: string }> = {
  new: { label: "Checking email", className: "bg-muted text-muted-foreground" },
  no_contact: { label: "No email found", className: "bg-muted text-muted-foreground" },
  ready: { label: "Ready", className: "bg-teal-600/10 text-teal-800 dark:text-teal-300" },
  drafted: { label: "Draft ready", className: "bg-amber-500/12 text-amber-800 dark:text-amber-300" },
  working: { label: "In progress", className: "bg-stone-500/10 text-stone-700 dark:text-stone-300" },
  sent: { label: "Sent", className: "bg-primary/12 text-primary" },
  failed: { label: "Failed", className: "bg-destructive/10 text-destructive" },
  interview: { label: OUTCOME_LABEL.interview, className: OUTCOME_CLASS.interview },
  replied: { label: OUTCOME_LABEL.replied, className: OUTCOME_CLASS.replied },
  rejected: { label: OUTCOME_LABEL.rejected, className: OUTCOME_CLASS.rejected },
  bounced: { label: OUTCOME_LABEL.bounced, className: OUTCOME_CLASS.bounced },
}

// Filter tabs; empty ones are hidden except the first two.
const TABS: { id: string; label: string; stages?: JobStage[] }[] = [
  { id: "all", label: "All" },
  { id: "ready", label: "Ready to contact", stages: ["ready"] },
  { id: "drafted", label: "Drafts", stages: ["drafted"] },
  { id: "working", label: "In progress", stages: ["working"] },
  { id: "sent", label: "No answer yet", stages: ["sent"] },
  { id: "answers", label: "Answers", stages: ["interview", "replied", "rejected"] },
  { id: "bounced", label: "Bounced", stages: ["bounced"] },
  { id: "failed", label: "Failed", stages: ["failed"] },
  { id: "no_contact", label: "No email", stages: ["new", "no_contact"] },
]

const CONTACT_DOT: Record<ContactStatus, string> = {
  new: "bg-teal-600",
  queued: "bg-stone-400",
  sending: "bg-stone-400",
  drafted: "bg-amber-500",
  sent: "bg-primary",
  bounced: "bg-orange-500",
  failed: "bg-destructive",
}

/** What the Stage column says about an email nobody answered yet, under "Sent". */
function MailNote({ mail }: { mail: JobMail }) {
  const { followUp, reply } = mail
  if (followUp?.state === "ready") {
    return <Link href="/campaigns/jobs/prepared" className="text-xs text-amber-800 underline-offset-2 hover:underline dark:text-amber-300">Follow-up to review</Link>
  }
  const text = followUp
    ? { writing: "Writing a follow-up…", sending: "Follow-up on its way", sent: "Followed up", failed: "No follow-up written" }[followUp.state]
    : reply?.outcome === "auto" ? OUTCOME_LABEL.auto : ""
  return text ? <span className="text-xs text-muted-foreground">{text}</span> : null
}

// A fixed locale and time zone render the same on the server and in the browser.
const shortDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })
const number = new Intl.NumberFormat("en-US")

const PAGE_SIZES = [25, 50, 100]

/** How a job board is named: the boards by their own names, the jobs the person typed in as theirs. */
const sourceName = (source: string) => (source === MANUAL_SOURCE ? MANUAL_LABEL : source)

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

export function CampaignBoard({ jobs: allJobs, credentials, hasResume, profile }: { jobs: CampaignJob[]; credentials: CampaignCredential[]; hasResume: boolean; profile: CampaignProfile }) {
  const router = useRouter()
  const [tab, setTab] = useState("all")
  const [query, setQuery] = useState("")
  const [source, setSource] = useState("all")
  const [sort, setSort] = useState<"found" | "posted">("found")
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(PAGE_SIZES[0])
  // Deleted jobs leave the list at once; the refresh that follows makes the server's list agree.
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const [refreshing, startRefresh] = useTransition()
  // The jobs the confirmation is about stay set after it closes, so its text doesn't change while it fades out.
  const [pendingDelete, setPendingDelete] = useState<CampaignJob[]>([])
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [cleanupOpen, setCleanupOpen] = useState(false)
  // The email the details are open for. It stays set while they close, like the jobs of the confirmation.
  const [details, setDetails] = useState<SentEmail | null>(null)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const sectionRef = useRef<HTMLElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  // Jobs with a delete under way, so a double click can't send the same request twice.
  const inFlight = useRef(new Set<string>())

  const jobs = useMemo(() => allJobs.filter((job) => !hidden.has(job.id)), [allJobs, hidden])
  const refresh = () => startRefresh(() => router.refresh())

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

  // Refresh while emails are being written or sent, follow-ups included, so stages move on their own.
  const working = tabCounts.working > 0 || jobs.some((job) => job.mail?.followUp?.state === "writing" || job.mail?.followUp?.state === "sending")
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

  // Any job can be ticked unless an email for it is in progress: to delete it, or, when it has an address, to email it.
  const selectable = visible.filter(canSelect)
  const pageSelectable = pageJobs.filter(canSelect)
  const pageSelected = pageSelectable.length > 0 && pageSelectable.every((job) => selected.has(job.id))
  const somePageSelected = pageSelectable.some((job) => selected.has(job.id))
  const allSelected = selectable.length > 0 && selectable.every((job) => selected.has(job.id))
  // Only jobs still in the list: ones that were deleted or have gone since they were ticked are not counted.
  const selectedJobs = useMemo(() => jobs.filter((job) => selected.has(job.id)), [jobs, selected])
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

  /** Brings back what one deletion removed. */
  const undo = async (stamp: string, ids?: string[]) => {
    try {
      const { restored } = await restoreDeleted(stamp)
      if (ids) setHidden((current) => new Set([...current].filter((id) => !ids.includes(id))))
      toast.success(`Brought back ${jobCount(restored)}.`)
      refresh()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not bring the jobs back.")
    }
  }

  /** Says what was deleted, with an Undo for as long as the message stays. */
  const announce = (result: DeleteResult, ids?: string[]) => {
    const left = result.busy ? ` ${jobCount(result.busy)} could not be deleted: ${result.busy === 1 ? "its email is" : "their emails are"} being written or sent.` : ""
    const { stamp } = result
    if (!result.deleted || !stamp) {
      toast.warning(`Nothing was deleted.${left}`)
      return
    }
    toast.success(`Deleted ${jobCount(result.deleted)}.${left}`, {
      duration: 10_000,
      action: { label: "Undo", onClick: () => void undo(stamp, ids) },
    })
  }

  /** Deletes jobs by id. Returns whether it worked. */
  const removeJobs = async (ids: string[]) => {
    const wanted = ids.filter((id) => !inFlight.current.has(id))
    if (!wanted.length) return false
    wanted.forEach((id) => inFlight.current.add(id))
    try {
      const result = await deleteJobsById(wanted)
      // When some were kept, which ones is for the refreshed list to say.
      if (!result.busy) setHidden((current) => new Set([...current, ...wanted]))
      setSelected((current) => new Set([...current].filter((id) => !wanted.includes(id))))
      announce(result, result.busy ? undefined : wanted)
      refresh()
      return true
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete the jobs.")
      return false
    } finally {
      wanted.forEach((id) => inFlight.current.delete(id))
    }
  }

  /** The trash button of a row. No confirmation: the message that follows has an Undo. */
  const rowDelete = (job: CampaignJob, className?: string) => (
    <Button
      variant="ghost"
      size="icon"
      className={cn("size-8 text-muted-foreground hover:text-destructive", className)}
      aria-label={`Delete ${job.title}`}
      title={canSelect(job) ? "Delete this job" : "An email for this job is being written or sent"}
      disabled={!canSelect(job)}
      onClick={() => void removeJobs([job.id])}
    >
      <Trash2 className="size-4" />
    </Button>
  )

  const confirmed = async () => {
    setDeleting(true)
    await removeJobs(pendingDelete.map((job) => job.id))
    setDeleting(false)
    setConfirmOpen(false)
  }

  return (
    <section ref={sectionRef} id="jobs" className="scroll-mt-4 rounded-xl border bg-card">
      <div data-pika="free" className="flex flex-wrap items-center gap-1 border-b px-3 pt-3">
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
        <Button variant="ghost" size="sm" className="mr-0.5 mb-1.5 ml-auto text-muted-foreground hover:text-destructive" onClick={() => setCleanupOpen(true)}>
          <Trash2 className="size-4" />Delete old jobs
        </Button>
      </div>

      <div className="flex flex-col gap-2 p-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="absolute top-2.5 left-3 size-4 text-muted-foreground" />
          <Input value={query} onChange={(event) => { setQuery(event.target.value); refilter() }} placeholder="Search role, company, location or email" className="pl-9" />
        </div>
        <NativeSelect aria-label="Job board" value={source} onChange={(event) => { setSource(event.target.value); refilter() }}>
          <NativeSelectOption value="all">All job boards</NativeSelectOption>
          {sources.map((name) => <NativeSelectOption key={name} value={name}>{sourceName(name)}</NativeSelectOption>)}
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
              <span>All {number.format(selectable.length)} jobs are selected.</span>
              <button type="button" className="font-medium text-primary hover:underline" onClick={() => setSelected(new Set())}>Clear selection</button>
            </>
          ) : (
            <>
              <span>The {number.format(pageSelectable.length)} jobs on this page are selected.</span>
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
        <div ref={listRef} aria-busy={refreshing} className={cn("relative w-full overflow-auto border-t transition-opacity md:max-h-[max(24rem,calc(100dvh-18rem))]", refreshing && "opacity-60")}>
          <table className="w-full caption-bottom text-sm">
            <TableHeader className="sticky top-0 z-[1] bg-card shadow-[inset_0_-1px_0_var(--border)] [&_tr]:border-b-0">
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-11 pl-3 md:w-10 md:pl-4">
                  <input
                    type="checkbox"
                    aria-label="Select the jobs on this page"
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
                <TableHead className="hidden text-right lg:table-cell">Found</TableHead>
                <TableHead className="hidden w-12 pr-3 md:table-cell"><span className="sr-only">Delete</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pageJobs.map((job) => (
                <TableRow key={job.id} data-state={selected.has(job.id) ? "selected" : undefined}>
                  <TableCell className="pl-3 md:pl-4">
                    <div className="flex flex-col items-start gap-1 md:block">
                      <input
                        type="checkbox"
                        aria-label={`Select ${job.title}`}
                        className="size-4 accent-primary disabled:opacity-30"
                        disabled={!canSelect(job)}
                        checked={selected.has(job.id)}
                        onChange={(event) => toggle(job.id, event.target.checked)}
                      />
                      {/* On a phone the trash sits under the tick box: a column of its own would be off-screen to the right. */}
                      {rowDelete(job, "-ml-1.5 size-7 md:hidden")}
                    </div>
                  </TableCell>
                  <TableCell className="max-w-80 whitespace-normal">
                    {/* A job added by hand may have no link. */}
                    {job.url ? (
                      <a href={job.url} target="_blank" rel="noreferrer" className="font-medium hover:underline">
                        {job.title}<ArrowUpRight className="ml-0.5 inline size-3 text-muted-foreground" />
                      </a>
                    ) : (
                      <p className="font-medium">{job.title}</p>
                    )}
                    <p className="text-xs text-muted-foreground">
                      {job.company} · {sourceName(job.source)}{job.postedAt ? ` · posted ${job.postedAt}` : ""}
                    </p>
                  </TableCell>
                  <TableCell className="hidden max-w-48 truncate text-sm text-muted-foreground md:table-cell">{job.location || "—"}</TableCell>
                  <TableCell className="whitespace-normal">
                    {job.contacts.length ? (
                      <ul data-pika="private" className="space-y-0.5">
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
                    {job.mail ? (
                      <button
                        type="button"
                        data-pika="free"
                        aria-haspopup="dialog"
                        title="See what happened to this email"
                        onClick={() => { setDetails({ jobTitle: job.title, company: job.company, mail: job.mail! }); setDetailsOpen(true) }}
                        className={cn("inline-flex items-center gap-0.5 rounded-full py-0.5 pr-1 pl-2 text-xs font-medium whitespace-nowrap outline-none hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ring", STAGES[job.stage].className)}
                      >
                        {STAGES[job.stage].label}<ChevronRight className="size-3" />
                      </button>
                    ) : (
                      <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap", STAGES[job.stage].className)}>
                        {STAGES[job.stage].label}
                      </span>
                    )}
                    {job.stage === "sent" && job.mail && <div className="mt-1"><MailNote mail={job.mail} /></div>}
                  </TableCell>
                  <TableCell className="hidden text-right text-xs text-muted-foreground lg:table-cell">{shortDate.format(new Date(job.foundAt))}</TableCell>
                  <TableCell className="hidden pr-3 text-right md:table-cell">{rowDelete(job)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </table>
        </div>
      ) : (
        <div className="px-6 py-14 text-center">
          <p className="font-medium">{jobs.length ? "No jobs match" : "No jobs yet"}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {jobs.length ? "Try another tab or a shorter search." : "Run a workflow with a Job Search node set to MongoDB, then come back. Or press Add a job above to type one in."}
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

      {selectedJobs.length > 0 && (
        <ActionBar
          jobs={selectedJobs}
          credentials={credentials}
          hasResume={hasResume}
          profile={profile}
          onClear={() => setSelected(new Set())}
          onQueued={() => { setSelected(new Set()); router.refresh() }}
          onDelete={() => { setPendingDelete(selectedJobs); setConfirmOpen(true) }}
        />
      )}

      <ReplyDialog item={details} open={detailsOpen} onOpenChange={setDetailsOpen} />

      <CleanupDialog
        open={cleanupOpen}
        onOpenChange={setCleanupOpen}
        onDeleted={(result) => { setCleanupOpen(false); announce(result); refresh() }}
      />

      <AlertDialog open={confirmOpen} onOpenChange={(open) => !deleting && setConfirmOpen(open)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {jobCount(pendingDelete.length)}?</AlertDialogTitle>
            <AlertDialogDescription>
              They leave this list and stay gone when your workflows find them again. Nothing is erased, and you can undo it right after.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <DeleteNotes jobs={pendingDelete} />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deleting}
              onClick={(event) => { event.preventDefault(); void confirmed() }}
            >
              {deleting ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  )
}

/** What else the person should know before deleting: emailed jobs and waiting drafts are not affected, ready ones are not emailed. */
function DeleteNotes({ jobs }: { jobs: CampaignJob[] }) {
  const sent = jobs.filter((job) => job.mail || job.stage === "sent").length
  const drafted = jobs.filter((job) => job.stage === "drafted").length
  const ready = jobs.filter((job) => job.stage === "ready").length
  const notes = [
    sent ? `${jobCount(sent)} already emailed. Your sent mail is not affected.` : "",
    drafted ? `${jobCount(drafted)} ${drafted === 1 ? "has" : "have"} a draft waiting. ${drafted === 1 ? "It stays" : "They stay"} on the Review drafts page.` : "",
    ready ? `${jobCount(ready)} ${ready === 1 ? "is" : "are"} ready to email and will not be emailed unless you undo this.` : "",
  ].filter(Boolean)
  if (!notes.length) return null
  return (
    <ul className="space-y-1 rounded-lg bg-muted/60 p-3 text-sm text-muted-foreground">
      {notes.map((note) => <li key={note}>{note}</li>)}
    </ul>
  )
}
