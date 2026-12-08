"use client"

import { Suspense, useEffect, useRef } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ErrorBoundary } from "react-error-boundary"
import {
    ActivityIcon, AlertTriangleIcon, ArrowRightIcon, CheckCircle2Icon, HistoryIcon, Loader2Icon, PlusIcon, SearchIcon, SearchXIcon, WorkflowIcon, XIcon,
    type LucideIcon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Kbd } from "@/components/ui/kbd"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { useEntitySearch } from "@/hooks/use-entity-search"
import { NodeIcon } from "@/features/executions/components/history/meta"
import { useCreateWorkflow, useShownWorkflowsParams, useSuspenseWorkflows } from "../hooks/use-workflows"
import { useWorkflowsParams } from "../hooks/use-workflows-params"
import type { WorkflowSort } from "../params"
import { WorkflowCard } from "./workflow-card"

const SORT_LABELS: Record<WorkflowSort, string> = { updated: "Last edited", created: "Newest first", name: "Name A–Z" }

// Columns follow the space the page actually has (the sidebar may be open), not the window width.
const GRID = "grid grid-cols-[repeat(auto-fill,minmax(min(100%,18rem),1fr))] gap-4"

/** Creates an empty workflow and opens it in the editor. */
function useCreateAndOpen() {
    const create = useCreateWorkflow()
    const router = useRouter()
    return {
        pending: create.isPending,
        create: () => create.mutate(undefined, { onSuccess: (workflow) => router.push(`/workflows/${workflow.id}`) }),
    }
}

/* ---------- Page frame ---------- */

export const WorkflowsContainer = ({ children }: { children: React.ReactNode }) => (
    <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
        <WorkflowsHeader />
        <ErrorBoundary fallback={null}>
            <Suspense fallback={<StatsSkeleton />}>
                <WorkflowStats />
            </Suspense>
        </ErrorBoundary>
        <WorkflowsToolbar />
        {children}
        <ErrorBoundary fallback={null}>
            <Suspense fallback={null}>
                <WorkflowsPagination />
            </Suspense>
        </ErrorBoundary>
    </div>
)

function WorkflowsHeader() {
    const { create, pending } = useCreateAndOpen()
    return (
        <header className="flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
                <h1 className="text-2xl font-semibold tracking-tight">Workflows</h1>
                <p className="mt-1 max-w-xl text-sm text-muted-foreground">
                    Automations that start on a trigger, like a schedule or a new sheet row, and run their steps for you.
                </p>
            </div>
            <div className="flex gap-2">
                <Button variant="outline" asChild>
                    <Link href="/executions"><HistoryIcon className="size-4" />Run history</Link>
                </Button>
                <Button onClick={create} disabled={pending}>
                    {pending ? <Loader2Icon className="size-4 animate-spin" /> : <PlusIcon className="size-4" />}
                    New workflow
                </Button>
            </div>
        </header>
    )
}

/* ---------- This week at a glance ---------- */

function Stat({ icon: Icon, label, value, hint, tone, href }: {
    icon: LucideIcon; label: string; value: string | number; hint: React.ReactNode; tone?: string; href?: string
}) {
    const body = (
        <>
            <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-muted-foreground">{label}</p>
                <Icon className={cn("size-4 text-muted-foreground/70", tone)} />
            </div>
            <p className={cn("mt-1.5 text-2xl font-semibold tracking-tight tabular-nums", tone)}>{value}</p>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">{hint}</p>
        </>
    )
    const className = "rounded-xl border bg-card px-4 py-3"
    return href
        ? <Link href={href} className={cn(className, "transition-colors hover:border-destructive/40 hover:bg-destructive/5")}>{body}</Link>
        : <div className={className}>{body}</div>
}

function WorkflowStats() {
    const { data } = useSuspenseWorkflows()
    const { workflows, runs, succeeded, failed, running } = data.stats
    if (workflows === 0) return null
    const finished = succeeded + failed
    const rate = finished ? Math.round((succeeded / finished) * 100) : null
    return (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat icon={WorkflowIcon} label="Workflows" value={workflows} hint={workflows === 1 ? "1 automation" : `${workflows} automations`} />
            <Stat icon={ActivityIcon} label="Runs this week" value={runs} hint={running ? `${running} running now` : "Last 7 days"} />
            <Stat
                icon={CheckCircle2Icon}
                label="Success rate"
                value={rate === null ? "—" : `${rate}%`}
                hint={finished ? `${succeeded} of ${finished} finished runs` : "No finished runs yet"}
                tone={rate !== null && rate < 80 ? "text-amber-700 dark:text-amber-400" : undefined}
            />
            <Stat
                icon={AlertTriangleIcon}
                label="Failed this week"
                value={failed}
                hint={failed ? <span className="inline-flex items-center gap-1">See what went wrong<ArrowRightIcon className="size-3" /></span> : "Nothing failed"}
                tone={failed ? "text-destructive" : undefined}
                href={failed ? "/executions?status=failed" : undefined}
            />
        </div>
    )
}

function StatsSkeleton() {
    return (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {Array.from({ length: 4 }, (_, index) => (
                <div key={index} className="space-y-2.5 rounded-xl border bg-card px-4 py-3">
                    <Skeleton className="h-3 w-20" />
                    <Skeleton className="h-7 w-12" />
                    <Skeleton className="h-3 w-28" />
                </div>
            ))}
        </div>
    )
}

/* ---------- Search and sort ---------- */

const isTyping = (target: EventTarget | null) =>
    target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))

function WorkflowsToolbar() {
    const [params, setParams] = useWorkflowsParams()
    const { searchValue, setSearchChange } = useEntitySearch({ params, setParams })
    const { updating } = useShownWorkflowsParams()
    const input = useRef<HTMLInputElement>(null)

    // "/" jumps to the search box, as in many apps.
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey || isTyping(event.target) || document.querySelector("[role=dialog]")) return
            event.preventDefault()
            input.current?.focus()
        }
        window.addEventListener("keydown", onKeyDown)
        return () => window.removeEventListener("keydown", onKeyDown)
    }, [])

    return (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative sm:max-w-80 sm:min-w-0 sm:flex-1">
                {updating
                    ? <Loader2Icon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />
                    : <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />}
                <Input
                    ref={input}
                    value={searchValue}
                    onChange={(event) => setSearchChange(event.target.value)}
                    onKeyDown={(event) => { if (event.key === "Escape") { setSearchChange(""); event.currentTarget.blur() } }}
                    placeholder="Search workflows"
                    aria-label="Search workflows"
                    className="h-9 bg-card pr-9 pl-9"
                />
                {searchValue ? (
                    <button type="button" onClick={() => setSearchChange("")} className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground" aria-label="Clear search">
                        <XIcon className="size-3.5" />
                    </button>
                ) : (
                    <Kbd className="pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 sm:inline-flex">/</Kbd>
                )}
            </div>
            <div className="flex shrink-0 items-center gap-2 sm:ml-auto">
                <span className="text-xs whitespace-nowrap text-muted-foreground">Sort by</span>
                <Select value={params.sort} onValueChange={(sort) => setParams({ ...params, sort: sort as WorkflowSort, page: 1 })}>
                    <SelectTrigger className="w-36 bg-card" aria-label="Sort workflows">
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent align="end">
                        {(Object.keys(SORT_LABELS) as WorkflowSort[]).map((sort) => <SelectItem key={sort} value={sort}>{SORT_LABELS[sort]}</SelectItem>)}
                    </SelectContent>
                </Select>
            </div>
        </div>
    )
}

/* ---------- The grid ---------- */

export const WorkflowsList = () => {
    const { data } = useSuspenseWorkflows()
    const [, setParams] = useWorkflowsParams()
    const { shown, updating } = useShownWorkflowsParams()
    const { create, pending } = useCreateAndOpen()

    // A page past the end (after deleting the last workflow on it, or from an old link)
    // moves back to the last page that has workflows.
    const pastTheEnd = !data.items.length && data.totalCount > 0 && data.page > data.totalPages
    useEffect(() => {
        if (pastTheEnd) setParams({ page: data.totalPages })
    }, [pastTheEnd, data.totalPages, setParams])

    if (data.stats.workflows === 0) return <FirstWorkflow />
    if (pastTheEnd) return <WorkflowsLoading />

    if (!data.items.length) {
        return (
            <div className={cn("flex flex-col items-center rounded-xl border border-dashed px-6 py-16 text-center transition-opacity", updating && "opacity-60")}>
                <SearchXIcon className="size-8 text-muted-foreground/60" />
                <p className="mt-3 font-medium">{shown.search ? <>No workflow matches &ldquo;{shown.search}&rdquo;</> : "Nothing on this page"}</p>
                {shown.search && <p className="mt-1 text-sm text-muted-foreground">Check the spelling, or search for part of the name.</p>}
                <Button variant="outline" size="sm" className="mt-4" onClick={() => setParams({ search: "", page: 1 })}>Show all workflows</Button>
            </div>
        )
    }

    return (
        <div className={cn(GRID, "transition-opacity", updating && "opacity-60")} aria-busy={updating}>
            {data.items.map((workflow) => <WorkflowCard key={workflow.id} workflow={workflow} />)}
            {!shown.search && data.page === data.totalPages && (
                <button
                    type="button"
                    onClick={create}
                    disabled={pending}
                    className="group flex min-h-44 flex-col items-center justify-center gap-2 rounded-xl border border-dashed text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-primary disabled:opacity-60"
                >
                    <span className="flex size-10 items-center justify-center rounded-xl border border-dashed transition-colors group-hover:border-primary/40">
                        {pending ? <Loader2Icon className="size-5 animate-spin" /> : <PlusIcon className="size-5" />}
                    </span>
                    <span className="text-sm font-medium">New workflow</span>
                    <span className="text-xs">Start from an empty canvas</span>
                </button>
            )}
        </div>
    )
}

/** Shown before the first workflow exists. */
function FirstWorkflow() {
    const { create, pending } = useCreateAndOpen()
    const steps = [
        { type: "GOOGLE_SHEETS_TRIGGER", label: "A new sheet row" },
        { type: "GEMINI", label: "AI writes a reply" },
        { type: "GMAIL_SEND", label: "Gmail sends it" },
    ]
    return (
        <div className="flex flex-col items-center rounded-2xl border border-dashed bg-card/50 px-6 py-14 text-center">
            <div className="flex items-center">
                {steps.map((step, index) => (
                    <div key={step.type} className="flex items-center">
                        {index > 0 && <span className="h-px w-6 bg-border sm:w-10" />}
                        <div className="flex flex-col items-center gap-2">
                            <span className="flex size-12 items-center justify-center rounded-2xl border bg-background shadow-sm">
                                <NodeIcon type={step.type} className="size-5 text-muted-foreground" />
                            </span>
                            <span className="hidden text-xs text-muted-foreground sm:block">{step.label}</span>
                        </div>
                    </div>
                ))}
            </div>
            <h2 className="mt-8 text-lg font-semibold tracking-tight">Automate your first task</h2>
            <p className="mt-1.5 max-w-md text-sm text-muted-foreground">
                A workflow starts with a trigger, like a schedule, a form or a new sheet row, then runs steps for you: AI writing, emails, sheets and social posts.
            </p>
            <Button className="mt-6" onClick={create} disabled={pending}>
                {pending ? <Loader2Icon className="size-4 animate-spin" /> : <PlusIcon className="size-4" />}
                Create a workflow
            </Button>
        </div>
    )
}

/* ---------- Paging ---------- */

function WorkflowsPagination() {
    const { data, isFetching } = useSuspenseWorkflows()
    const [, setParams] = useWorkflowsParams()
    const { shown, updating } = useShownWorkflowsParams()
    if (data.totalPages <= 1) return null
    const from = (data.page - 1) * shown.pageSize + 1
    const to = Math.min(data.totalCount, data.page * shown.pageSize)
    const go = (page: number) => {
        setParams({ page })
        window.scrollTo({ top: 0, behavior: "smooth" })
    }
    return (
        <div className="flex items-center justify-between gap-4">
            <p className="text-sm text-muted-foreground tabular-nums">{from === to ? from : `${from}–${to}`} of {data.totalCount}</p>
            <div className="flex gap-2">
                <Button variant="outline" size="sm" disabled={!data.hasPrevPage || isFetching || updating} onClick={() => go(data.page - 1)}>Previous</Button>
                <Button variant="outline" size="sm" disabled={!data.hasNextPage || isFetching || updating} onClick={() => go(data.page + 1)}>Next</Button>
            </div>
        </div>
    )
}

/* ---------- Loading and errors ---------- */

export const WorkflowsLoading = () => (
    <div className={GRID} aria-busy="true" aria-label="Loading workflows">
        {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className="rounded-xl border bg-card p-4">
                <div className="flex items-center gap-2.5">
                    {Array.from({ length: 3 }, (_, tile) => <Skeleton key={tile} className="size-8 rounded-lg" />)}
                </div>
                <Skeleton className="mt-5 h-4 w-2/3" />
                <Skeleton className="mt-2 h-3 w-1/2" />
                <div className="mt-4 border-t pt-3"><Skeleton className="h-3 w-1/3" /></div>
            </div>
        ))}
    </div>
)

export const WorkflowsError = () => (
    <div className="flex flex-col items-center rounded-xl border border-destructive/25 bg-destructive/5 px-6 py-14 text-center">
        <AlertTriangleIcon className="size-7 text-destructive" />
        <p className="mt-3 font-medium">Your workflows could not be loaded</p>
        <p className="mt-1 text-sm text-muted-foreground">Check your connection, then try again.</p>
        <Button variant="outline" size="sm" className="mt-4" onClick={() => window.location.reload()}>Try again</Button>
    </div>
)
