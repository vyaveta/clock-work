"use client"

import { useState } from "react"
import { ChevronDownIcon, CornerDownRightIcon, MailIcon, UserCheckIcon } from "lucide-react"
import { Segmented } from "@/features/executions/components/shared/fields"
import { cn } from "@/lib/utils"
import { DataView } from "./data-view"
import { CopyButton } from "./client-bits"
import { NodeIcon, STEP_STATUS, formatDuration, stepAnchor, type StepStatus } from "./meta"

/** What a For each step did for one of its items. */
export type TimelineItem = {
    /** 1 for the first item. */
    number: number
    status: StepStatus
    startedAt?: string
    completedAt?: string | null
    /** The steps inside the loop, in workflow order. Steps that didn't run for this item (the other If/Else branch) are listed too. */
    steps: TimelineStep[]
}

export type TimelineStep = {
    nodeId: string
    label: string
    nodeType: string
    status: StepStatus
    /** Inside a loop: which item the step ran for ("<loop id>:<number>"). Left out on the main path. */
    scope?: string
    startedAt?: string
    completedAt?: string | null
    settings?: unknown
    input?: unknown
    output?: unknown
    error?: string | null
    email?: { to?: string; sent?: boolean } | null
    /** A short line under the status: why a node did not run, which branch an If/Else took, how long a Delay waits. */
    note?: string
    /** Set on a For each step: the items it went through so far, and how many there will be when that is known. */
    loop?: { total: number | null; items: TimelineItem[] }
}

type Tab = "output" | "input" | "settings" | "error"
const TAB_LABELS: Record<Tab, string> = { output: "Output", input: "Input", settings: "Settings", error: "Error" }

const hasData = (value: unknown) => value !== null && value !== undefined && !(typeof value === "object" && !Array.isArray(value) && !Object.keys(value as object).length)

/** Items shown at first, and how many more each press of "Show more" adds. */
const ITEMS_PAGE = 20

/** One line about an item: what failed, who it emailed, or how it went. */
function itemSummary(item: TimelineItem) {
    const failed = item.steps.find((step) => step.status === "failed")
    if (failed) {
        // Some steps (Modify, Delay, If/Else) begin their message with their own name, which "failed" already says.
        const reason = failed.error?.startsWith(`${failed.label}: `) ? failed.error.slice(failed.label.length + 2) : failed.error
        return `${failed.label} failed${reason ? `: ${reason}` : ""}`
    }
    const emailed = item.steps.find((step) => step.email?.to)
    if (emailed?.email?.to) return `${emailed.email.sent ? "Sent an email to" : "Tried to email"} ${emailed.email.to}`
    // Which way a branch went, or how an approval ended, says more than a count of steps.
    const branched = item.steps.find((step) => step.status !== "skipped" && step.note && (step.note.startsWith("Took the") || step.nodeType === "APPROVAL"))
    if (branched) return `${branched.label}: ${branched.note!.charAt(0).toLowerCase()}${branched.note!.slice(1)}`
    const ran = item.steps.filter((step) => step.status !== "skipped").length
    return `${ran} ${ran === 1 ? "step" : "steps"} ran`
}

function LoopItem({ item, runHref }: { item: TimelineItem; runHref?: string }) {
    const [open, setOpen] = useState(false)
    const meta = STEP_STATUS[item.status]
    const duration = item.startedAt ? formatDuration(item.startedAt, item.completedAt) : null

    return (
        <li className={cn("rounded-lg border bg-background", item.status === "failed" && "border-destructive/30")}>
            <button
                type="button"
                onClick={() => setOpen(!open)}
                aria-expanded={open}
                className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors hover:bg-muted/40"
            >
                <span className={cn("size-2 shrink-0 rounded-full", meta.dot)} aria-hidden />
                <span className="shrink-0 text-sm font-medium">Item {item.number.toLocaleString()}</span>
                <span className="sr-only">{meta.label}</span>
                <span className={cn("min-w-0 flex-1 truncate text-xs", item.status === "failed" ? "text-destructive" : "text-muted-foreground")}>{itemSummary(item)}</span>
                {duration && <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{duration}</span>}
                <ChevronDownIcon className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
            </button>
            {open && (
                <div className="border-t px-3 pt-3">
                    <StepTimeline steps={item.steps} runHref={runHref} />
                </div>
            )}
        </li>
    )
}

/** What a For each step did for each item. Failed items can be listed on their own, and long lists are shown a page at a time. */
function LoopItems({ loop, runHref }: { loop: NonNullable<TimelineStep["loop"]>; runHref?: string }) {
    const failed = loop.items.filter((item) => item.status === "failed").length
    const [onlyFailed, setOnlyFailed] = useState(false)
    const [shown, setShown] = useState(ITEMS_PAGE)
    const [open, setOpen] = useState(failed > 0 || loop.items.length <= 3)
    if (!loop.items.length) return null

    const list = onlyFailed ? loop.items.filter((item) => item.status === "failed") : loop.items
    const visible = list.slice(0, shown)

    return (
        <div className="mt-3">
            <button
                type="button"
                onClick={() => setOpen(!open)}
                aria-expanded={open}
                className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
                <ChevronDownIcon className={cn("size-3.5 transition-transform", !open && "-rotate-90")} />
                {open ? "Hide" : "Show"} {loop.items.length === 1 ? "the item" : `${loop.items.length.toLocaleString()} items`}
            </button>
            {open && (
                <div className="mt-2 space-y-2">
                    {failed > 0 && (
                        <Segmented
                            label="Which items to show"
                            value={onlyFailed ? "failed" : "all"}
                            onChange={(value) => {
                                setOnlyFailed(value === "failed")
                                setShown(ITEMS_PAGE)
                            }}
                            options={[
                                { value: "all", label: `All ${loop.items.length.toLocaleString()}` },
                                { value: "failed", label: `Failed ${failed.toLocaleString()}` },
                            ]}
                        />
                    )}
                    <ol className="space-y-1.5">
                        {visible.map((item) => <LoopItem key={item.number} item={item} runHref={runHref} />)}
                    </ol>
                    {list.length > visible.length && (
                        <button
                            type="button"
                            onClick={() => setShown(shown + ITEMS_PAGE)}
                            className="text-xs font-medium text-primary underline-offset-2 hover:underline"
                        >
                            Show {Math.min(ITEMS_PAGE, list.length - visible.length).toLocaleString()} more ({(list.length - visible.length).toLocaleString()} left)
                        </button>
                    )}
                </div>
            )}
        </div>
    )
}

function StepItem({ step, last, runHref = "" }: { step: TimelineStep; last: boolean; runHref?: string }) {
    const tabs = (["error", "output", "input", "settings"] as Tab[]).filter((tab) => tab === "error" ? Boolean(step.error) : hasData(step[tab]))
    const [open, setOpen] = useState(step.status === "failed")
    const [tab, setTab] = useState<Tab | undefined>(tabs[0])
    const meta = STEP_STATUS[step.status]
    const duration = step.startedAt ? formatDuration(step.startedAt, step.completedAt) : null
    const expandable = tabs.length > 0
    const current = tab && tabs.includes(tab) ? tab : tabs[0]

    return (
        <li className="relative flex gap-4">
            {/* Rail: node icon with a status dot, joined to the next step by a line. */}
            <div className="flex flex-col items-center">
                <span className={cn(
                    "relative flex size-10 shrink-0 items-center justify-center rounded-xl border bg-card shadow-xs",
                    step.status === "skipped" && "border-dashed opacity-60",
                    step.status === "failed" && "border-destructive/40",
                )}>
                    <NodeIcon type={step.nodeType} className="size-[18px]" />
                    <span className={cn("absolute -right-1 -bottom-1 size-3 rounded-full ring-2 ring-card", meta.dot)} />
                </span>
                {!last && <span className="my-1 w-px flex-1 bg-border" />}
            </div>

            <div className={cn("min-w-0 flex-1", !last && "pb-5")}>
                <button
                    type="button"
                    disabled={!expandable}
                    onClick={() => setOpen(!open)}
                    className={cn("flex w-full items-start gap-3 rounded-lg py-1.5 text-left", expandable && "cursor-pointer")}
                    aria-expanded={expandable ? open : undefined}
                >
                    <div className="min-w-0 flex-1">
                        <p className={cn("font-medium", step.status === "skipped" && "text-muted-foreground")}>{step.label}</p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                            <span className={cn("font-medium", meta.text)}>{meta.label}</span>
                            {duration && <span>· {duration}</span>}
                            {step.note && <span className="inline-flex items-center gap-1">· <CornerDownRightIcon className="size-3" />{step.note}</span>}
                        </p>
                    </div>
                    {expandable && <ChevronDownIcon className={cn("mt-1 size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />}
                </button>

                {step.email?.to && (
                    <a href={`${runHref}#${stepAnchor("email", step)}`} data-pika="private" className="mt-1 inline-flex items-center gap-1.5 rounded-md bg-primary/8 px-2 py-1 text-xs text-primary hover:bg-primary/12">
                        <MailIcon className="size-3.5" />
                        {step.email.sent ? "Sent an email to" : "Tried to email"} <span className="font-medium">{step.email.to}</span>
                    </a>
                )}

                {step.nodeType === "APPROVAL" && step.status === "running" && (
                    <a href="/approvals" className="mt-1 inline-flex items-center gap-1.5 rounded-md bg-primary/8 px-2 py-1 text-xs font-medium text-primary hover:bg-primary/12">
                        <UserCheckIcon className="size-3.5" />
                        Answer it on the Approvals page
                    </a>
                )}

                {step.status === "failed" && step.error && !open && (
                    <p className="mt-1 line-clamp-2 text-sm text-destructive">{step.error}</p>
                )}

                {step.loop && <LoopItems loop={step.loop} runHref={runHref} />}

                {open && expandable && current && (
                    <div className="mt-3 overflow-hidden rounded-xl border bg-muted/20">
                        <div data-pika="free" className="flex items-center gap-1 border-b bg-card px-2 py-1.5">
                            {tabs.map((name) => (
                                <button
                                    key={name}
                                    type="button"
                                    onClick={() => setTab(name)}
                                    className={cn(
                                        "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                                        name === current ? (name === "error" ? "bg-destructive/10 text-destructive" : "bg-primary/10 text-primary") : "text-muted-foreground hover:bg-muted hover:text-foreground",
                                    )}
                                >
                                    {TAB_LABELS[name]}
                                </button>
                            ))}
                            <CopyButton
                                className="ml-auto"
                                value={current === "error" ? step.error ?? "" : JSON.stringify(step[current], null, 2)}
                            />
                        </div>
                        <div data-pika="private" className="max-h-[32rem] overflow-auto p-4">
                            {current === "error"
                                ? <p className="text-sm whitespace-pre-wrap break-words text-destructive">{step.error}</p>
                                : <DataView value={step[current]} />}
                        </div>
                    </div>
                )}
            </div>
        </li>
    )
}

/**
 * Vertical list of every node in the run, including ones that did not run. Pass `runHref` when
 * the run's emails are on another page (the run page), so each step's email links there.
 */
export function StepTimeline({ steps, runHref }: { steps: TimelineStep[]; runHref?: string }) {
    if (!steps.length) return <p className="text-sm text-muted-foreground">No steps were recorded for this run.</p>
    return (
        <ol>
            {steps.map((step, index) => <StepItem key={step.nodeId} step={step} last={index === steps.length - 1} runHref={runHref} />)}
        </ol>
    )
}
