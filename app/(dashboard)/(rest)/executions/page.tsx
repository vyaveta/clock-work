import Link from "next/link"
import { WhenOpen } from "@/features/sidebar/components/sidebar-context"
import { ChevronLeftIcon, ChevronRightIcon, HistoryIcon, MailIcon, WorkflowIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { requirePage } from "@/lib/page-access"
import { getExecutionUsage } from "@/lib/execution-limits"
import { cn } from "@/lib/utils"
import { blockingLimit } from "@/features/executions/limits"
import { LimitNotice } from "@/features/executions/components/history/limit-notice"
import { getExecutionList, parseFilters, type ExecutionListItem } from "@/features/executions/server/queries"
import { ExecutionFilters } from "@/features/executions/components/history/filters"
import { AutoRefresh, RelativeTime } from "@/features/executions/components/history/client-bits"
import { StepDots } from "@/features/executions/components/history/step-dots"
import { NodeIcon, RUN_STATUS, StatusBadge, formatDuration, triggerText, type RunStatus } from "@/features/executions/components/history/meta"
import type { Metadata } from "next"

export const metadata: Metadata = { title: "Executions" }

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

function Stat({ label, value, hint, tone }: { label: string; value: number; hint: string; tone?: string }) {
    return (
        <div className="px-5 py-4">
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className={cn("mt-1 text-2xl font-semibold tabular-nums", tone)}>{value.toLocaleString()}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>
        </div>
    )
}

function ExecutionRow({ execution }: { execution: ExecutionListItem }) {
    const status = execution.status as RunStatus
    const meta = RUN_STATUS[status]
    const failedSteps = execution.steps.filter((step) => step.status === "failed").length
    const duration = formatDuration(execution.startedAt, execution.completedAt)

    return (
        <Link
            href={`/executions/${execution.id}`}
            className="group grid grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-2 px-4 py-3.5 transition-colors hover:bg-muted/50 sm:px-5 md:grid-cols-[auto_minmax(0,1fr)_9rem_6rem_7rem_6rem_auto]"
        >
            <span className={cn("flex size-8 items-center justify-center rounded-full", meta.badge)}>
                <meta.icon className={cn("size-4", status === "RUNNING" && "animate-spin")} />
            </span>

            <div className="min-w-0">
                <p className="truncate text-sm font-medium">{execution.title}</p>
                <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-muted-foreground">
                    <NodeIcon type={execution.triggerType} className="size-3.5 shrink-0" />
                    <span className="shrink-0">{triggerText(execution.triggerType, execution.triggerData)}</span>
                    {status === "SUCCESS" && failedSteps > 0 && (
                        <span className="shrink-0 text-amber-700 dark:text-amber-300">· recovered from {failedSteps} failed step{failedSteps > 1 ? "s" : ""}</span>
                    )}
                    {status === "FAILED" && execution.error && <span className="truncate text-destructive">· {execution.error}</span>}
                    {/* A run skipped because its owner reached an execution limit says so. */}
                    {execution.source === "limit" && execution.error && <span className="truncate">· {execution.error}</span>}
                </p>
            </div>

            <div className="hidden md:block"><StepDots steps={execution.steps} /></div>

            <div className="hidden md:block">
                {execution.emailCount > 0 ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                        <MailIcon className="size-3" />{execution.emailCount} sent
                    </span>
                ) : <span className="text-xs text-muted-foreground/60">—</span>}
            </div>

            <RelativeTime date={execution.startedAt} className="hidden text-sm text-muted-foreground md:block" />
            <span className="hidden text-sm tabular-nums text-muted-foreground md:block">{duration ?? (status === "RUNNING" ? "…" : "—")}</span>

            {/* Small screens: the essentials stacked under the title. */}
            <div className="col-span-2 col-start-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground md:hidden">
                <StatusBadge status={status} className="h-5 px-2" />
                <RelativeTime date={execution.startedAt} />
                {duration && <span>{duration}</span>}
                {execution.emailCount > 0 && <span className="text-primary">{execution.emailCount} email{execution.emailCount > 1 ? "s" : ""} sent</span>}
            </div>

            <ChevronRightIcon className="row-start-1 size-4 text-muted-foreground/50 transition-transform group-hover:translate-x-0.5 group-hover:text-muted-foreground md:col-start-7" />
        </Link>
    )
}

export default async function ExecutionsPage({ searchParams }: Props) {
    const session = await requirePage("/executions")
    const rawParams = await searchParams
    const filters = parseFilters(rawParams)
    const [{ items, total, counts, emailTotal, sources, pageCount }, usage] = await Promise.all([
        getExecutionList(session.user.id, filters),
        getExecutionUsage(session.user.id),
    ])
    // Set while the person has used up a day or a month of runs; new runs are skipped until then.
    const now = new Date()
    const limitHit = blockingLimit(
        { daily: usage.daily.limit, monthly: usage.monthly.limit },
        { day: usage.daily.used, month: usage.monthly.used },
        now,
    )
    const allRuns = Object.values(counts).reduce((sum, count) => sum + count, 0)
    const filtered = Boolean(filters.status || filters.source || filters.q || filters.emails)

    const pageHref = (page: number) => {
        const next = new URLSearchParams()
        for (const [key, value] of Object.entries(rawParams)) if (typeof value === "string" && key !== "page") next.set(key, value)
        if (page > 1) next.set("page", String(page))
        return `/executions${next.size ? `?${next}` : ""}`
    }

    return (
        <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
            <AutoRefresh active={counts.RUNNING > 0} />

            <header className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Executions</h1>
                    <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
                        Every workflow run and campaign email: what started it, what each step did, and every email that went out.
                    </p>
                </div>
                <WhenOpen page="/workflows">
                    <Button variant="outline" asChild>
                        <Link href="/workflows"><WorkflowIcon className="size-4" />Workflows</Link>
                    </Button>
                </WhenOpen>
            </header>

            {limitHit && <LimitNotice hit={limitHit} now={now} upgrade={usage.upgrade} />}

            <section className="grid grid-cols-2 divide-x divide-y rounded-xl border bg-card lg:grid-cols-4 lg:divide-y-0">
                <Stat label="Runs" value={allRuns} hint={filtered ? "Matching your filters" : "All time"} />
                <Stat label="Succeeded" value={counts.SUCCESS} hint="Finished every step" tone="text-primary" />
                <Stat label="Failed" value={counts.FAILED} hint="Open one to see why" tone={counts.FAILED ? "text-destructive" : undefined} />
                <Stat label="Emails sent" value={emailTotal} hint="From workflows and campaigns" />
            </section>

            <ExecutionFilters counts={counts} sources={sources} />

            <section className="overflow-hidden rounded-xl border bg-card">
                <div className="hidden grid-cols-[auto_minmax(0,1fr)_9rem_6rem_7rem_6rem_auto] gap-x-4 border-b bg-muted/40 px-5 py-2.5 text-xs font-medium text-muted-foreground md:grid">
                    <span className="w-8" />
                    <span>Run</span>
                    <span>Steps</span>
                    <span>Emails</span>
                    <span>Started</span>
                    <span>Duration</span>
                    <span className="w-4" />
                </div>

                {items.length ? (
                    <div className="divide-y">
                        {items.map((execution) => <ExecutionRow key={execution.id} execution={execution} />)}
                    </div>
                ) : (
                    <div className="flex flex-col items-center px-6 py-16 text-center">
                        <span className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                            <HistoryIcon className="size-6" />
                        </span>
                        <p className="mt-4 font-medium">{filtered ? "No runs match these filters" : "No runs yet"}</p>
                        <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                            {filtered
                                ? "Try another status or workflow, or clear the search."
                                : "Run a workflow, or let a trigger start one. Each run shows up here with every step and email."}
                        </p>
                        <Button variant="outline" className="mt-5" asChild>
                            <Link href={filtered ? "/executions" : "/workflows"}>{filtered ? "Clear filters" : "Open workflows"}</Link>
                        </Button>
                    </div>
                )}

                {pageCount > 1 && (
                    <footer className="flex items-center justify-between gap-3 border-t px-5 py-3 text-sm text-muted-foreground">
                        <span>Page {filters.page} of {pageCount} · {total.toLocaleString()} runs</span>
                        <div className="flex gap-2">
                            <Button variant="outline" size="sm" asChild>
                                <Link href={pageHref(filters.page - 1)} aria-disabled={filters.page <= 1} className={cn(filters.page <= 1 && "pointer-events-none opacity-50")}>
                                    <ChevronLeftIcon className="size-4" />Newer
                                </Link>
                            </Button>
                            <Button variant="outline" size="sm" asChild>
                                <Link href={pageHref(filters.page + 1)} aria-disabled={filters.page >= pageCount} className={cn(filters.page >= pageCount && "pointer-events-none opacity-50")}>
                                    Older<ChevronRightIcon className="size-4" />
                                </Link>
                            </Button>
                        </div>
                    </footer>
                )}
            </section>
        </div>
    )
}
