"use client"

import Link from "next/link"
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react"
import { useAtomValue, useSetAtom } from "jotai"
import { toast } from "sonner"
import {
    ArrowRightIcon, ArrowUpRightIcon, BanIcon, CheckIcon, ChevronUpIcon, ListTreeIcon, Loader2Icon, MinusIcon, PlayIcon,
    SquareTerminalIcon, XIcon, type LucideIcon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { CopyButton, RelativeTime, useNow } from "@/features/executions/components/history/client-bits"
import { NodeIcon, formatDuration } from "@/features/executions/components/history/meta"
import { useLiveRun, useLiveRunUpdates, type LiveRun, type LiveStep } from "@/features/executions/hooks/use-workflow-runs"
import { RUN_CANCELLED_EVENT } from "@/features/executions/hooks/use-node-status"
import { usePreferences } from "@/features/settings/hooks/use-preferences"
import { editorAtom, runHistoryAtom } from "@/store/atoms"

/**
 * The live execution console under the workflow canvas. Closed by default; its bar always says
 * how the latest run is doing. Open, it lists what happened, as it happens: each step starting
 * and finishing, how long it took, the branch it took or the time it waited, what it added to
 * the run's data, emails it sent, and errors in full. Click a step's name to find it on the canvas.
 *
 * It reads the run from the execution history (see useLiveRun), so it shows runs started from
 * anywhere: this page's button, a schedule, a sheet, a feed or a form.
 */

type Tone = "run" | "start" | "running" | "success" | "error" | "skip" | "stop"

type Line = {
    key: string
    /** When it happened, in milliseconds. */
    at: number | null
    tone: Tone
    step?: Pick<LiveStep, "nodeId" | "nodeType" | "label">
    text: string
    details?: string[]
}

const TONES: Record<Tone, { icon: LucideIcon; iconClass: string; textClass?: string; spin?: boolean }> = {
    run: { icon: PlayIcon, iconClass: "text-foreground", textClass: "font-medium" },
    start: { icon: ArrowRightIcon, iconClass: "text-muted-foreground", textClass: "text-muted-foreground" },
    running: { icon: Loader2Icon, iconClass: "text-amber-600 dark:text-amber-400", spin: true },
    success: { icon: CheckIcon, iconClass: "text-primary" },
    error: { icon: XIcon, iconClass: "text-destructive", textClass: "text-destructive" },
    skip: { icon: MinusIcon, iconClass: "text-muted-foreground", textClass: "text-muted-foreground" },
    stop: { icon: BanIcon, iconClass: "text-muted-foreground", textClass: "text-muted-foreground" },
}

const MIN_HEIGHT = 140
const DEFAULT_HEIGHT = 260
/** Canvas height the console always leaves free. */
const CANVAS_ROOM = 160
const KEYBOARD_STEP = 32

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`
const time = (value: Date | string | null) => (value ? new Date(value).getTime() : null)

/** The run as log lines, oldest first. */
function buildLines(run: LiveRun): Line[] {
    const running = run.status === "RUNNING"
    const runEnd = time(run.completedAt)
    const lines: Line[] = []

    for (const step of run.steps) {
        if (!step.startedAt) continue
        const who = { nodeId: step.nodeId, nodeType: step.nodeType, label: step.label }
        const live = running && step.status === "running"
        lines.push({
            key: `${step.nodeId}:start`,
            at: time(step.startedAt),
            tone: live ? "running" : "start",
            step: who,
            text: live && step.note ? `Started · ${step.note}` : "Started",
        })
        if (live) continue

        const took = formatDuration(step.startedAt, step.completedAt)
        const end = { key: `${step.nodeId}:end`, at: time(step.completedAt) ?? runEnd, step: who }
        if (step.status === "success") {
            lines.push({
                ...end,
                tone: "success",
                text: [took ? `Done in ${took}` : "Done", step.note].filter(Boolean).join(" · "),
                details: [
                    ...(step.email ? [`${step.email.sent ? "Sent an email to" : "Tried to email"} ${step.email.to}`] : []),
                    ...step.result,
                ],
            })
        } else if (step.status === "failed") {
            lines.push({ ...end, tone: "error", text: took ? `Failed after ${took}` : "Failed", details: [step.error ?? "No error message was recorded."] })
        } else {
            // Cancelled, or still marked running in a run that has ended.
            lines.push({ ...end, tone: "stop", text: "Stopped when the run ended" })
        }
    }
    // Array.sort is stable, so a step's start stays before its end when both share a moment.
    lines.sort((a, b) => (a.at ?? 0) - (b.at ?? 0))
    lines.unshift({ key: "run:start", at: time(run.startedAt), tone: "run", text: `Run started · ${run.trigger}` })
    if (running) return lines

    for (const step of run.steps) {
        if (step.status !== "skipped") continue
        lines.push({ key: `${step.nodeId}:skip`, at: runEnd, tone: "skip", step: { nodeId: step.nodeId, nodeType: step.nodeType, label: step.label }, text: step.note ?? "Not run" })
    }
    const took = formatDuration(run.startedAt, run.completedAt)
    const failed = run.steps.filter((step) => step.status === "failed").length
    if (run.status === "SUCCESS") {
        lines.push({
            key: "run:end", at: runEnd, tone: "success", text: took ? `Run finished in ${took}` : "Run finished",
            details: failed ? [`${plural(failed, "step")} failed, and the run went on down the error path.`] : undefined,
        })
    } else if (run.status === "FAILED") {
        // The failing step's line already says why, so its error isn't repeated here.
        const said = run.steps.some((step) => step.status === "failed" && step.error === run.error)
        lines.push({ key: "run:end", at: runEnd, tone: "error", text: took ? `Run failed after ${took}` : "Run failed", details: run.error && !said ? [run.error] : undefined })
    } else {
        lines.push({ key: "run:end", at: runEnd, tone: "stop", text: "Run cancelled", details: run.error ? [run.error] : undefined })
    }
    return lines
}

/** The step that stopped a failed run, when known. */
const failedStep = (run: LiveRun) =>
    run.steps.find((step) => step.nodeId === run.errorNodeId) ?? run.steps.filter((step) => step.status === "failed").at(-1)

/** Steps that already show a toast of their own when they fail (see their node.tsx). */
const TOASTS_ITSELF = new Set(["JOB_SCRAPER", "HR_EMAIL_FINDER"])

/**
 * Passes on what has just happened to the latest run: why it failed, as a toast that can't be missed, since the
 * console is often closed; and to the canvas that it was cancelled, so no step is left spinning.
 */
function useRunNews(run: LiveRun | null | undefined) {
    const last = useRef<{ id?: string; status?: string }>(undefined)
    useEffect(() => {
        if (run === undefined) return
        const before = last.current
        last.current = { id: run?.id, status: run?.status }
        // A newer run has taken over, so what went wrong with the one before is old news.
        if (before?.id && before.id !== run?.id) toast.dismiss(`run-failed-${before.id}`)
        if (run?.status === "CANCELLED") window.dispatchEvent(new Event(RUN_CANCELLED_EVENT))
        // A run that had already ended when the editor opened is history, not news.
        if (run?.status !== "FAILED" || !before || (before.id === run.id && before.status !== "RUNNING")) return
        const step = failedStep(run)
        if (step && TOASTS_ITSELF.has(step.nodeType)) return
        toast.error(step ? `Run failed at ${step.label}` : "Run failed", {
            id: `run-failed-${run.id}`,
            description: run.error ?? step?.error ?? undefined,
            duration: 12_000,
        })
    }, [run])
}

const clock = (at: number | null) =>
    at === null ? "" : new Date(at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false })

const asText = (lines: Line[]) => lines
    .map((line) => [
        `${clock(line.at)}  ${line.step ? `${line.step.label}: ` : ""}${line.text}`,
        ...(line.details ?? []).map((detail) => `          ${detail}`),
    ].join("\n"))
    .join("\n")

/** Time since a moment, ticking every second. */
function Elapsed({ since }: { since: Date | string }) {
    const now = useNow(1000)
    if (now === null) return null
    return <span className="tabular-nums">{formatDuration(since, new Date(now))}</span>
}

/** The one-line status in the console bar. */
function Summary({ run, starting }: { run: LiveRun | null | undefined; starting: boolean }) {
    if (run?.status === "RUNNING") {
        const current = run.steps.filter((step) => step.status === "running").at(-1)
        const finished = run.steps.filter((step) => step.status === "success" || step.status === "failed").length
        return (
            <span className="flex min-w-0 items-center gap-2">
                <Loader2Icon className="size-3.5 shrink-0 animate-spin text-amber-600 dark:text-amber-400" />
                <span className="truncate">
                    <span className="font-medium">Running</span>
                    {current && <> · {current.label}{current.note && <span className="text-muted-foreground"> · {current.note}</span>}</>}
                </span>
                <span className="hidden shrink-0 text-muted-foreground tabular-nums md:inline">
                    · {finished} of {plural(run.steps.length, "step")} done · <Elapsed since={run.startedAt} />
                </span>
            </span>
        )
    }
    if (starting) {
        return <span className="flex items-center gap-2"><Loader2Icon className="size-3.5 animate-spin text-muted-foreground" />Starting the run…</span>
    }
    if (!run) return <span className="text-muted-foreground">No runs yet</span>

    if (run.status === "FAILED") {
        const failed = failedStep(run)
        return (
            <span className="flex min-w-0 items-center gap-2">
                <XIcon className="size-3.5 shrink-0 text-destructive" />
                <span className="shrink-0 font-medium text-destructive">Last run failed{failed ? ` at ${failed.label}` : ""}</span>
                {run.error && <span className="truncate text-muted-foreground">· {run.error}</span>}
            </span>
        )
    }
    const took = formatDuration(run.startedAt, run.completedAt)
    return (
        <span className="flex min-w-0 items-center gap-2">
            {run.status === "SUCCESS" ? <CheckIcon className="size-3.5 shrink-0 text-primary" /> : <BanIcon className="size-3.5 shrink-0 text-muted-foreground" />}
            <span className="shrink-0 font-medium">{run.status === "SUCCESS" ? "Last run succeeded" : "Last run was cancelled"}</span>
            <span className="truncate text-muted-foreground">· {took ? `took ${took} · ` : ""}<RelativeTime date={run.startedAt} /></span>
        </span>
    )
}

export function ExecutionConsole({ workflowId }: { workflowId: string }) {
    const [open, setOpen] = useState(false)
    const [height, setHeight] = useState(DEFAULT_HEIGHT)
    /** Height of the editor the console sits in, so it can't cover the whole canvas. */
    const [room, setRoom] = useState<number | null>(null)
    const { run, isPending, isError, starting } = useLiveRun(workflowId)
    useLiveRunUpdates()
    useRunNews(run)
    const editor = useAtomValue(editorAtom)
    const setRunHistory = useSetAtom(runHistoryAtom)
    const { reduceMotion } = usePreferences()

    const lines = useMemo(() => (run ? buildLines(run) : []), [run])
    const panelRef = useRef<HTMLElement>(null)
    const logRef = useRef<HTMLDivElement>(null)
    // Follow new lines while the log is scrolled to the bottom; stay put once the user scrolls up.
    const following = useRef(true)

    const maxHeight = Math.max(MIN_HEIGHT, (room ?? DEFAULT_HEIGHT + CANVAS_ROOM) - CANVAS_ROOM)
    const shownHeight = Math.min(height, maxHeight)
    const resizeTo = (next: number) => setHeight(Math.round(Math.min(Math.max(next, MIN_HEIGHT), maxHeight)))

    useEffect(() => {
        const area = panelRef.current?.parentElement
        if (!area) return
        const observer = new ResizeObserver(([entry]) => setRoom(entry.contentRect.height))
        observer.observe(area)
        return () => observer.disconnect()
    }, [])

    useEffect(() => {
        following.current = true
    }, [run?.id])

    useEffect(() => {
        const log = logRef.current
        if (open && log && following.current) log.scrollTop = log.scrollHeight
    }, [lines, open])

    const startResize = (event: PointerEvent<HTMLDivElement>) => {
        event.preventDefault()
        const startY = event.clientY
        const startHeight = shownHeight
        const move = (moved: globalThis.PointerEvent) => resizeTo(startHeight + startY - moved.clientY)
        const stop = () => {
            window.removeEventListener("pointermove", move)
            window.removeEventListener("pointerup", stop)
            window.removeEventListener("pointercancel", stop)
        }
        window.addEventListener("pointermove", move)
        window.addEventListener("pointerup", stop)
        window.addEventListener("pointercancel", stop)
    }

    const resizeWithKeys = (event: KeyboardEvent<HTMLDivElement>) => {
        if (event.key === "ArrowUp") resizeTo(shownHeight + KEYBOARD_STEP)
        else if (event.key === "ArrowDown") resizeTo(shownHeight - KEYBOARD_STEP)
        else if (event.key === "Home") resizeTo(MIN_HEIGHT)
        else if (event.key === "End") resizeTo(maxHeight)
        else return
        event.preventDefault()
    }

    const showOnCanvas = (nodeId: string) => {
        if (!editor?.getNode(nodeId)) {
            toast.info("That step isn't on the canvas any more.")
            return
        }
        editor.setNodes((nodes) => nodes.map((node) => (node.selected === (node.id === nodeId) ? node : { ...node, selected: node.id === nodeId })))
        const still = reduceMotion || window.matchMedia("(prefers-reduced-motion: reduce)").matches
        void editor.fitView({ nodes: [{ id: nodeId }], duration: still ? 0 : 400, maxZoom: 1.25 })
    }

    const logId = `execution-console-${workflowId}`

    return (
        <section
            ref={panelRef}
            aria-label="Execution console"
            className="relative flex shrink-0 flex-col border-t bg-background"
            style={open ? { height: shownHeight } : undefined}
        >
            {open && (
                <div
                    role="separator"
                    aria-orientation="horizontal"
                    aria-label="Resize the console"
                    aria-controls={logId}
                    aria-valuenow={shownHeight}
                    aria-valuemin={MIN_HEIGHT}
                    aria-valuemax={maxHeight}
                    aria-valuetext={`${shownHeight} pixels tall`}
                    tabIndex={0}
                    onPointerDown={startResize}
                    onKeyDown={resizeWithKeys}
                    className="absolute inset-x-0 -top-1 z-10 h-2 cursor-row-resize touch-none outline-none after:absolute after:inset-x-0 after:top-1 after:h-px hover:after:bg-primary/60 focus-visible:after:h-0.5 focus-visible:after:bg-primary"
                />
            )}

            <div className="flex h-9 shrink-0 items-center gap-1.5 px-2 text-xs">
                <button
                    type="button"
                    onClick={() => setOpen(!open)}
                    aria-expanded={open}
                    aria-controls={logId}
                    className="flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 font-medium transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                    <SquareTerminalIcon className="size-3.5" />
                    Console
                    <ChevronUpIcon className={cn("size-3.5 text-muted-foreground transition-transform", open && "rotate-180")} />
                </button>
                <span className="h-4 w-px shrink-0 bg-border" aria-hidden />
                <div className="min-w-0 flex-1 px-1" aria-live="polite">
                    {isPending ? <span className="text-muted-foreground">Checking for runs…</span>
                        : isError ? <span className="text-muted-foreground">Couldn&apos;t read the latest run. Trying again shortly.</span>
                            : <Summary run={run} starting={starting} />}
                </div>
                {run && (
                    <div className="flex shrink-0 items-center gap-0.5">
                        {open && lines.length > 0 && <CopyButton value={asText(lines)} label="Copy log" className="hidden sm:inline-flex" />}
                        <Button type="button" variant="ghost" size="xs" className="text-muted-foreground" aria-haspopup="dialog" onClick={() => setRunHistory({ open: true, runId: run.id })} title="This run's steps and data">
                            <ListTreeIcon className="size-3.5" /><span className="hidden sm:inline">Steps</span>
                        </Button>
                        <Button variant="ghost" size="xs" className="text-muted-foreground" asChild>
                            <Link href={`/executions/${run.id}`} title="Open this run's page">
                                <span className="hidden sm:inline">Run page</span><ArrowUpRightIcon className="size-3.5" />
                            </Link>
                        </Button>
                    </div>
                )}
            </div>

            {open && (
                <div
                    id={logId}
                    ref={logRef}
                    onScroll={(event) => {
                        const log = event.currentTarget
                        following.current = log.scrollHeight - log.scrollTop - log.clientHeight < 32
                    }}
                    className="min-h-0 flex-1 overflow-y-auto border-t bg-muted/30 py-1.5 font-mono text-xs leading-5"
                >
                    {!run ? (
                        <p className="px-3 py-2 font-sans text-sm text-muted-foreground">
                            {isPending ? "Loading…"
                                : starting ? "Waiting for the run to start. Its steps show up here as they happen."
                                    : "No runs yet. Click Execute workflow, or let the trigger start one: every step shows up here as it happens."}
                        </p>
                    ) : (
                        <ol aria-label="Latest run, step by step" data-pika="private free">
                            {lines.map((line) => {
                                const tone = TONES[line.tone]
                                return (
                                    <li key={line.key} className="grid grid-cols-[4.5rem_1rem_minmax(0,1fr)] gap-x-2 px-3 py-0.5 hover:bg-muted/60">
                                        <time className="text-muted-foreground tabular-nums" dateTime={line.at === null ? undefined : new Date(line.at).toISOString()}>{clock(line.at)}</time>
                                        <tone.icon className={cn("mt-[3px] size-3.5", tone.iconClass, tone.spin && "animate-spin")} aria-hidden />
                                        <div className="min-w-0">
                                            <p className="break-words">
                                                {line.step && (
                                                    <button
                                                        type="button"
                                                        onClick={() => showOnCanvas(line.step!.nodeId)}
                                                        title="Show on the canvas"
                                                        className="mr-1.5 inline-flex items-center gap-1 rounded align-top font-sans font-medium text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                                                    >
                                                        <NodeIcon type={line.step.nodeType} className="size-3" />{line.step.label}
                                                    </button>
                                                )}
                                                <span className={tone.textClass}>{line.text}</span>
                                            </p>
                                            {line.details?.map((detail, index) => (
                                                <p key={index} className={cn("break-words whitespace-pre-wrap", line.tone === "error" ? "text-destructive/90" : "text-muted-foreground")}>
                                                    {detail}
                                                </p>
                                            ))}
                                        </div>
                                    </li>
                                )
                            })}
                        </ol>
                    )}
                </div>
            )}
        </section>
    )
}
