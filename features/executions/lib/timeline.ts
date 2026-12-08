import { nodeLabel } from "@/features/executions/node-labels"
import { describeDelay, toDelayData } from "@/features/executions/components/delay/config"
import { stepStatus, type RunStatus } from "@/features/executions/components/history/meta"
import type { StoredEmail } from "@/features/executions/components/history/email-card"
import type { TimelineStep } from "@/features/executions/components/history/step-timeline"

/**
 * Turns a recorded run into the list of steps the history shows: every node the run could
 * reach, in order, with the ones that never ran explained. Shared by the run page, the
 * workflow editor's run history and its live console, so they always tell the same story.
 */

type PlannedNode = { id: string; type: string; label?: string; from?: { node: string; output: string }[] }

type RecordedStep = {
    nodeId: string
    label: string
    nodeType: string
    status: string
    startedAt: Date
    completedAt: Date | null
    settings: unknown
    /** Left out where only a summary is shown (the live console). */
    input?: unknown
    output: unknown
    error: string | null
    email: unknown
}

export const BRANCH_LABELS: Record<string, string> = { true: "True", false: "False" }

const branchTaken = (output: unknown) =>
    output && typeof output === "object" && "branch" in output && typeof output.branch === "string" ? output.branch : undefined

/**
 * Why a planned step never ran, worked out from the connections into it. Runs from before
 * the plan recorded connections get the general message.
 */
function whyNotRun(node: PlannedNode, recorded: Map<string, RecordedStep>, status: RunStatus) {
    const links = (node.from ?? []).map((link) => ({ link, source: recorded.get(link.node) }))
    for (const { link, source } of links) {
        if (source?.status === "success" && link.output in BRANCH_LABELS) {
            const taken = branchTaken(source.output) ?? (link.output === "true" ? "false" : "true")
            return `Skipped: ${source.label} took the ${BRANCH_LABELS[taken] ?? taken} branch`
        }
    }
    for (const { link, source } of links) {
        if (source?.status === "success" && link.output === "error") return `Not needed: ${source.label} didn't fail`
    }
    if (status === "RUNNING") return "Waiting"
    if (status !== "SUCCESS") return "Not reached: the run stopped before this step"
    if (links.length && links.every(({ source }) => !source)) return "Skipped: the step before it didn't run"
    return "Not reached in this run"
}

/** A short line under steps that branch or wait: which branch an If/Else took, how long a Delay waits. */
function stepNote(step: Pick<RecordedStep, "nodeType" | "status" | "output" | "settings">) {
    const branch = branchTaken(step.output)
    if (branch) return `Took the ${BRANCH_LABELS[branch] ?? branch} branch`
    if (step.nodeType === "DELAY") {
        const wait = describeDelay(toDelayData(step.settings))
        if (step.status === "running") return `Waiting ${wait}`
        if (step.status === "success") return `Waited ${wait}`
    }
    return undefined
}

/** Every planned node in order, then any recorded step the plan doesn't list; nodes that never started show as "Not run". */
export function buildTimeline(run: { status: string; plan: unknown; steps: RecordedStep[] }): TimelineStep[] {
    const status = run.status as RunStatus
    const plan = (Array.isArray(run.plan) ? run.plan : []) as PlannedNode[]
    const recorded = new Map(run.steps.map((step) => [step.nodeId, step]))

    return [
        ...plan.map((node) => ({ node, step: recorded.get(node.id) })),
        ...run.steps.filter((step) => !plan.some((node) => node.id === step.nodeId)).map((step) => ({ node: undefined, step })),
    ].map(({ node, step }): TimelineStep => step ? {
        nodeId: step.nodeId,
        label: step.label,
        nodeType: step.nodeType,
        status: stepStatus(step.status),
        startedAt: step.startedAt.toISOString(),
        completedAt: step.completedAt?.toISOString() ?? null,
        settings: step.settings,
        input: step.input,
        output: step.output,
        error: step.error,
        email: step.email as StoredEmail | null,
        note: stepNote(step),
    } : {
        nodeId: node!.id,
        label: node!.label ?? nodeLabel(node!.type),
        nodeType: node!.type,
        status: "skipped",
        note: whyNotRun(node!, recorded, status),
    })
}

/**
 * One line about a value, for places with no room for the full data view, e.g.
 * `{ total: 25, jobs: [25 items], … }`. Long text is cut, nested data is counted.
 */
export function previewValue(value: unknown, max = 160): string {
    const describe = (item: unknown, depth: number): string => {
        if (item === null || item === undefined) return "empty"
        if (typeof item === "string") return JSON.stringify(item.length > 60 ? `${item.slice(0, 60)}…` : item)
        if (typeof item === "number" || typeof item === "boolean") return String(item)
        if (Array.isArray(item)) {
            if (depth > 0 || !item.length) return `[${item.length} item${item.length === 1 ? "" : "s"}]`
            return `[${item.slice(0, 3).map((entry) => describe(entry, depth + 1)).join(", ")}${item.length > 3 ? `, … ${item.length} items` : ""}]`
        }
        if (typeof item === "object") {
            const entries = Object.entries(item)
            if (depth > 0) return entries.length ? `{${entries.length} field${entries.length === 1 ? "" : "s"}}` : "{}"
            return `{ ${entries.slice(0, 4).map(([key, entry]) => `${key}: ${describe(entry, depth + 1)}`).join(", ")}${entries.length > 4 ? ", …" : ""} }`
        }
        return String(item)
    }
    const text = describe(value, 0)
    return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

/** The variables a step added, one short line each, e.g. `jobSearch: { total: 25, … }`. */
export function previewOutput(output: unknown): string[] {
    if (!output || typeof output !== "object" || Array.isArray(output)) return []
    // An If/Else adds no variables; its output is the branch, which the step note already says.
    if (branchTaken(output)) return []
    if ("truncated" in output && output.truncated === true) return ["Too large to preview here; open the run to see all of it."]
    return Object.entries(output).slice(0, 4).map(([key, value]) => `${key}: ${previewValue(value)}`)
}
