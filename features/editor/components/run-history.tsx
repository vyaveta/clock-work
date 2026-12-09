"use client"

import Link from "next/link"
import { useAtom, useSetAtom } from "jotai"
import { useEffect } from "react"
import { ArrowLeftIcon, ArrowUpRightIcon, ChevronRightIcon, HistoryIcon, MailIcon, RotateCcwIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { LocalDateTime, RelativeTime } from "@/features/executions/components/history/client-bits"
import { NodeIcon, RUN_STATUS, StatusBadge, formatDuration, type RunStatus } from "@/features/executions/components/history/meta"
import { RunAlerts, skippedItemsOf } from "@/features/executions/components/history/run-alerts"
import { StepDots } from "@/features/executions/components/history/step-dots"
import { StepTimeline } from "@/features/executions/components/history/step-timeline"
import { useRunDetail, useRunInProgress, useWorkflowRuns, type WorkflowRunItem } from "@/features/executions/hooks/use-workflow-runs"
import { runHistoryAtom } from "@/store/atoms"

/**
 * This workflow's run history, inside its editor: the latest runs, and any one of them step by
 * step, built from the same pieces as the Executions page. The full history, with search and
 * filters, stays on that page (`/executions?source=<workflow id>`).
 */

/** The editor header's History button. A dot shows while a run is going. */
export function RunHistoryButton({ workflowId }: { workflowId: string }) {
    const setPanel = useSetAtom(runHistoryAtom)
    const running = useRunInProgress(workflowId)
    return (
        <Button variant="ghost" size="sm" aria-haspopup="dialog" onClick={() => setPanel({ open: true, runId: null })}>
            <span className="relative">
                <HistoryIcon className="size-4" />
                {running && <span className="absolute -top-0.5 -right-0.5 size-2 animate-pulse rounded-full bg-amber-500 ring-2 ring-background" />}
            </span>
            History
            {running && <span className="sr-only">(a run is in progress)</span>}
        </Button>
    )
}

export function RunHistoryPanel({ workflowId, workflowName }: { workflowId: string; workflowName: string }) {
    const [panel, setPanel] = useAtom(runHistoryAtom)
    // Leaving the editor from inside the panel (its links) closes it, so it isn't open on the next workflow.
    useEffect(() => () => setPanel({ open: false, runId: null }), [setPanel])
    return (
        <Sheet open={panel.open} onOpenChange={(open) => setPanel((current) => ({ ...current, open }))}>
            <SheetContent className="gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-xl">
                {panel.runId
                    ? <RunView id={panel.runId} onBack={() => setPanel({ open: true, runId: null })} />
                    : <RunList workflowId={workflowId} workflowName={workflowName} onOpen={(runId) => setPanel({ open: true, runId })} />}
            </SheetContent>
        </Sheet>
    )
}

const plural = (count: number, word: string) => `${count.toLocaleString()} ${word}${count === 1 ? "" : "s"}`

function RunList({ workflowId, workflowName, onOpen }: { workflowId: string; workflowName: string; onOpen: (runId: string) => void }) {
    const { data, isPending, isError, refetch, isRefetching } = useWorkflowRuns(workflowId)
    const allRunsHref = `/executions?source=${encodeURIComponent(workflowId)}`

    return (
        <>
            <SheetHeader className="border-b pr-12">
                <SheetTitle>Run history</SheetTitle>
                <SheetDescription>Runs of {workflowName}, newest first. Open one to see what each step did.</SheetDescription>
                {data && data.total > 0 && (
                    <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        <span><span className="font-medium text-foreground tabular-nums">{data.total.toLocaleString()}</span> {data.total === 1 ? "run" : "runs"}</span>
                        {data.counts.SUCCESS > 0 && <span className="text-primary">{data.counts.SUCCESS.toLocaleString()} succeeded</span>}
                        {data.counts.FAILED > 0 && <span className="text-destructive">{data.counts.FAILED.toLocaleString()} failed</span>}
                        {data.counts.RUNNING > 0 && <span className="text-amber-700 dark:text-amber-300">{data.counts.RUNNING.toLocaleString()} running</span>}
                        {data.counts.CANCELLED > 0 && <span>{data.counts.CANCELLED.toLocaleString()} cancelled</span>}
                    </p>
                )}
            </SheetHeader>

            <div className="min-h-0 flex-1 overflow-y-auto">
                {isPending ? (
                    <div className="divide-y" aria-label="Loading runs">
                        {Array.from({ length: 5 }, (_, index) => (
                            <div key={index} className="flex items-start gap-3 px-4 py-3.5">
                                <Skeleton className="size-8 rounded-full" />
                                <div className="flex-1 space-y-2"><Skeleton className="h-4 w-2/5" /><Skeleton className="h-3 w-3/5" /></div>
                            </div>
                        ))}
                    </div>
                ) : isError ? (
                    <div className="flex flex-col items-center px-6 py-14 text-center">
                        <p className="font-medium">Couldn&apos;t load the run history</p>
                        <p className="mt-1 text-sm text-muted-foreground">Check your connection, then try again.</p>
                        <Button variant="outline" size="sm" className="mt-4" onClick={() => refetch()} disabled={isRefetching}>
                            <RotateCcwIcon className="size-4" />Try again
                        </Button>
                    </div>
                ) : data.items.length === 0 ? (
                    <div className="flex flex-col items-center px-6 py-14 text-center">
                        <span className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary"><HistoryIcon className="size-6" /></span>
                        <p className="mt-4 font-medium">No runs yet</p>
                        <p className="mt-1 max-w-xs text-sm text-muted-foreground">
                            Click Execute workflow, or let its trigger start a run. Each run shows up here with every step.
                        </p>
                    </div>
                ) : (
                    <ul className="divide-y">
                        {data.items.map((run) => <li key={run.id}><RunRow run={run} onOpen={onOpen} /></li>)}
                    </ul>
                )}
            </div>

            <SheetFooter className="border-t sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-muted-foreground">
                    {data && data.total > data.items.length
                        ? `Showing the latest ${data.items.length} of ${plural(data.total, "run")}.`
                        : "Search and filter every run on the Executions page."}
                </p>
                <Button variant="outline" size="sm" asChild>
                    <Link href={allRunsHref}>Full history<ArrowUpRightIcon className="size-4" /></Link>
                </Button>
            </SheetFooter>
        </>
    )
}

function RunRow({ run, onOpen }: { run: WorkflowRunItem; onOpen: (runId: string) => void }) {
    const status = run.status as RunStatus
    const meta = RUN_STATUS[status]
    const duration = formatDuration(run.startedAt, run.completedAt)
    const failedSteps = run.steps.filter((step) => step.status === "failed").length

    return (
        <button
            type="button"
            onClick={() => onOpen(run.id)}
            className="group flex w-full items-start gap-3 px-4 py-3.5 text-left transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
        >
            <span className={cn("mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full", meta.badge)}>
                <meta.icon className={cn("size-4", status === "RUNNING" && "animate-spin")} />
            </span>
            <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-3">
                    <p className="flex min-w-0 items-center gap-1.5 text-sm font-medium">
                        <NodeIcon type={run.triggerType} className="size-3.5 shrink-0" />
                        <span className="truncate">{run.trigger}</span>
                    </p>
                    <RelativeTime date={run.startedAt} className="shrink-0 text-xs text-muted-foreground" />
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
                    <StatusBadge status={status} className="h-5 px-2" />
                    <StepDots steps={run.steps} />
                    {duration && <span className="tabular-nums">{duration}</span>}
                    {run.emailCount > 0 && (
                        <span className="inline-flex items-center gap-1 text-primary"><MailIcon className="size-3" />{plural(run.emailCount, "email")} sent</span>
                    )}
                </div>
                {status === "FAILED" && run.error && <p className="mt-1.5 line-clamp-2 text-xs break-words text-destructive">{run.error}</p>}
                {status === "SUCCESS" && failedSteps > 0 && (
                    <p className="mt-1.5 text-xs text-amber-700 dark:text-amber-300">Recovered from {plural(failedSteps, "failed step")}</p>
                )}
            </div>
            <ChevronRightIcon className="mt-2 size-4 shrink-0 text-muted-foreground/50 transition-transform group-hover:translate-x-0.5 group-hover:text-muted-foreground" />
        </button>
    )
}

function RunView({ id, onBack }: { id: string; onBack: () => void }) {
    const { data: run, isPending, isError, error } = useRunDetail(id)
    const runHref = `/executions/${id}`
    const status = run?.status as RunStatus | undefined
    const failedSteps = run?.steps.filter((step) => step.status === "failed") ?? []
    const failedNode = run?.steps.find((step) => step.nodeId === run.errorNodeId) ?? failedSteps.at(-1)
    const ran = run?.steps.filter((step) => step.status !== "skipped").length ?? 0
    const duration = run ? formatDuration(run.startedAt, run.completedAt) : null

    return (
        <>
            <SheetHeader className="gap-2 border-b pr-12">
                <Button variant="ghost" size="xs" className="-ml-2 w-fit text-muted-foreground" onClick={onBack}>
                    <ArrowLeftIcon className="size-3.5" />All runs
                </Button>
                {run && status ? (
                    <>
                        <div className="flex min-w-0 flex-wrap items-center gap-2">
                            <SheetTitle className="flex min-w-0 items-center gap-1.5">
                                <NodeIcon type={run.triggerType} className="size-4 shrink-0" />
                                <span className="truncate">{run.trigger}</span>
                            </SheetTitle>
                            <StatusBadge status={status} className="h-5 px-2" />
                        </div>
                        <SheetDescription className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                            <LocalDateTime date={run.startedAt} />
                            {duration && <><span aria-hidden>·</span><span>took {duration}</span></>}
                            {run.emailCount > 0 && <><span aria-hidden>·</span><span className="text-primary">{plural(run.emailCount, "email")} sent</span></>}
                        </SheetDescription>
                    </>
                ) : (
                    <>
                        <SheetTitle className="sr-only">Run</SheetTitle>
                        <SheetDescription className="sr-only">One run of this workflow, step by step.</SheetDescription>
                        {isPending && <Skeleton className="h-5 w-1/2" />}
                    </>
                )}
            </SheetHeader>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
                {isPending ? (
                    <div className="space-y-4" aria-label="Loading the run">
                        {Array.from({ length: 4 }, (_, index) => (
                            <div key={index} className="flex gap-4"><Skeleton className="size-10 rounded-xl" /><div className="flex-1 space-y-2 pt-1"><Skeleton className="h-4 w-1/3" /><Skeleton className="h-3 w-1/4" /></div></div>
                        ))}
                    </div>
                ) : isError || !run || !status ? (
                    <p className="text-sm text-destructive">{error?.message ?? "Couldn't load this run."}</p>
                ) : (
                    <>
                        <RunAlerts status={status} error={run.error} failedNode={failedNode} failedSteps={failedSteps} skippedItems={skippedItemsOf(run.steps)} />
                        <div className="flex items-center justify-between text-xs text-muted-foreground">
                            <span className="font-medium text-foreground">Steps</span>
                            <span>{ran} of {run.steps.length} ran · click a step for details</span>
                        </div>
                        <StepTimeline steps={run.steps} runHref={runHref} />
                    </>
                )}
            </div>

            <SheetFooter className="border-t sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-muted-foreground">Emails, posts and the trigger&apos;s data are on the run&apos;s own page.</p>
                <Button variant="outline" size="sm" asChild>
                    <Link href={runHref}>Open run page<ArrowUpRightIcon className="size-4" /></Link>
                </Button>
            </SheetFooter>
        </>
    )
}
