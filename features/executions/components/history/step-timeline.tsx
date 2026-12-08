"use client"

import { useState } from "react"
import { ChevronDownIcon, CornerDownRightIcon, MailIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { DataView } from "./data-view"
import { CopyButton } from "./client-bits"
import { NodeIcon, STEP_STATUS, formatDuration, type StepStatus } from "./meta"

export type TimelineStep = {
    nodeId: string
    label: string
    nodeType: string
    status: StepStatus
    startedAt?: string
    completedAt?: string | null
    settings?: unknown
    input?: unknown
    output?: unknown
    error?: string | null
    email?: { to?: string; sent?: boolean } | null
    /** A short line under the status: why a node did not run, which branch an If/Else took, how long a Delay waits. */
    note?: string
}

type Tab = "output" | "input" | "settings" | "error"
const TAB_LABELS: Record<Tab, string> = { output: "Output", input: "Input", settings: "Settings", error: "Error" }

const hasData = (value: unknown) => value !== null && value !== undefined && !(typeof value === "object" && !Array.isArray(value) && !Object.keys(value as object).length)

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
                    <a href={`${runHref}#email-${step.nodeId}`} className="mt-1 inline-flex items-center gap-1.5 rounded-md bg-primary/8 px-2 py-1 text-xs text-primary hover:bg-primary/12">
                        <MailIcon className="size-3.5" />
                        {step.email.sent ? "Sent an email to" : "Tried to email"} <span className="font-medium">{step.email.to}</span>
                    </a>
                )}

                {step.status === "failed" && step.error && !open && (
                    <p className="mt-1 line-clamp-2 text-sm text-destructive">{step.error}</p>
                )}

                {open && expandable && current && (
                    <div className="mt-3 overflow-hidden rounded-xl border bg-muted/20">
                        <div className="flex items-center gap-1 border-b bg-card px-2 py-1.5">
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
                        <div className="max-h-[32rem] overflow-auto p-4">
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
