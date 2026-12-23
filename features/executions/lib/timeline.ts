import { nodeLabel } from "@/features/executions/node-labels"
import { databaseNote } from "@/features/executions/lib/database-note"
import { DECISION_LABELS, type ApprovalDecision } from "@/features/executions/components/approval/config"
import { describeDelay, toDelayData } from "@/features/executions/components/delay/config"
import { summarizeChanges } from "@/features/executions/components/modify/config"
import { stepStatus, type RunStatus, type StepStatus } from "@/features/executions/components/history/meta"
import type { StoredEmail } from "@/features/executions/components/history/email-card"
import type { TimelineItem, TimelineStep } from "@/features/executions/components/history/step-timeline"

/**
 * Turns a recorded run into the list of steps the history shows: every node the run could
 * reach, in order, with the ones that never ran explained. Shared by the run page, the
 * workflow editor's run history and its live console, so they always tell the same story.
 *
 * A For each loop runs its steps once per item. Those rows are told apart by their scope (see
 * ExecutionStep.scope) and shown under the loop's own step, one entry per item.
 */

type PlannedNode = {
    id: string
    type: string
    label?: string
    from?: { node: string; output: string }[]
    /** The For each loop this node is inside, when it is. */
    loop?: string
}

type RecordedStep = {
    nodeId: string
    label: string
    nodeType: string
    /** "" on the main path; in a loop, which item the step ran for. */
    scope: string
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

export const BRANCH_LABELS: Record<string, string> = { true: "True", false: "False", approved: "Approved", rejected: "Rejected" }
const OTHER_BRANCH: Record<string, string> = { true: "false", false: "true", approved: "rejected", rejected: "approved" }

const branchTaken = (output: unknown) =>
    output && typeof output === "object" && "branch" in output && typeof output.branch === "string" ? output.branch : undefined

const asDecision = (value: unknown): ApprovalDecision | undefined => {
    const decision = value && typeof value === "object" && "decision" in value ? value.decision : undefined
    return decision === "approved" || decision === "rejected" || decision === "expired" ? decision : undefined
}

/** How an Approval step ended: from what it recorded it used, or else from the variable it added (the live console has only that). */
const decisionOf = (step: Pick<RecordedStep, "input" | "output">) =>
    asDecision(step.input) ?? (step.output && typeof step.output === "object" ? Object.values(step.output).map(asDecision).find(Boolean) : undefined)

/** Which output a branching step went down, when that was recorded. No answer in time goes down "rejected". */
const branchOf = (step: Pick<RecordedStep, "nodeType" | "input" | "output">) => {
    if (step.nodeType !== "APPROVAL") return branchTaken(step.output)
    const decision = decisionOf(step)
    return decision && (decision === "approved" ? "approved" : "rejected")
}

/**
 * Why a planned step never ran, worked out from the connections into it. Runs from before
 * the plan recorded connections get the general message.
 */
function whyNotRun(node: PlannedNode, recorded: Map<string, RecordedStep>, status: RunStatus) {
    const links = (node.from ?? []).map((link) => ({ link, source: recorded.get(link.node) }))
    for (const { link, source } of links) {
        if (source?.status === "success" && link.output in BRANCH_LABELS) {
            const taken = branchOf(source) ?? OTHER_BRANCH[link.output]
            // While a run is going, a step on the branch taken may simply not have started yet.
            if (taken === link.output) continue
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

/** The chat services, by the step that sends to them. */
const CHAT_SERVICES: Record<string, string> = { DISCORD_MESSAGE: "Discord", SLACK_MESSAGE: "Slack", TELEGRAM_MESSAGE: "Telegram", WHATSAPP_MESSAGE: "WhatsApp" }

/** A short line under steps that branch, wait or change variables: which branch an If/Else took, how long a Delay waits, what a Modify changed, how an Approval ended. */
function stepNote(step: Pick<RecordedStep, "nodeType" | "status" | "input" | "output" | "settings">) {
    if (step.nodeType === "APPROVAL") {
        if (step.status === "running") return "Waiting for approval"
        const decision = step.status === "success" ? decisionOf(step) : undefined
        return decision && DECISION_LABELS[decision]
    }
    const branch = branchTaken(step.output)
    if (branch) return `Took the ${BRANCH_LABELS[branch] ?? branch} branch`
    // A Modify step records each change it made as its input (so removals show too, which its output can't).
    if (step.nodeType === "MODIFY" && step.status === "success") return summarizeChanges(step.input)
    // A Supabase or Redis step records what it asked for before it ran, and the variable it added says how it went.
    if ((step.nodeType === "SUPABASE" || step.nodeType === "REDIS") && step.status === "success") return databaseNote(step.nodeType, step.input, step.output)
    // A chat step records how many messages it was sent as, before sending.
    if (CHAT_SERVICES[step.nodeType] && step.status === "success") {
        const service = CHAT_SERVICES[step.nodeType]
        const parts = step.input && typeof step.input === "object" && "parts" in step.input ? step.input.parts : undefined
        return typeof parts === "number" && parts > 1 ? `Sent to ${service} in ${parts} messages` : `Sent to ${service}`
    }
    // A Send SMS step records how many parts the text is billed as, before sending.
    if (step.nodeType === "SMS_MESSAGE" && step.status === "success") {
        const parts = step.input && typeof step.input === "object" && "parts" in step.input ? step.input.parts : undefined
        return typeof parts === "number" && parts > 1 ? `Sent as an SMS in ${parts} parts` : "Sent as an SMS"
    }
    // An Assets step records which asset it took, or which it deleted.
    if (step.nodeType === "ASSETS" && step.status === "success" && step.input && typeof step.input === "object") {
        const input = step.input as Record<string, unknown>
        if (input.action === "delete") {
            const name = typeof input.asset === "string" && input.asset ? `“${input.asset}”` : "an asset"
            return input.deleted === false ? `Nothing to delete: ${name} was already gone` : `Deleted ${name}`
        }
        // What an Image storage step recorded before this step was Assets: the name was under "picture".
        const asset = typeof input.asset === "string" ? input.asset : typeof input.picture === "string" ? input.picture : undefined
        if (asset) return `Picked “${asset}”${input.restarted === true ? ", starting over" : ""}`
    }
    // An Image card step records which card it drew, before drawing it.
    if (step.nodeType === "IMAGE_CARD" && step.status === "success" && step.input && typeof step.input === "object") {
        const { card, size } = step.input as Record<string, unknown>
        if (typeof card === "string") return `Drew a ${card.toLowerCase()} card${typeof size === "string" ? `, ${size}` : ""}`
    }
    // An Apify step records how many items it got back.
    if (step.nodeType === "APIFY" && step.status === "success" && step.input && typeof step.input === "object") {
        const items = "items" in step.input ? step.input.items : undefined
        const stored = "savedToSheet" in step.input ? step.input.savedToSheet : undefined
        if (typeof items === "number") return `Got ${count(items, "item")}${typeof stored === "number" ? `, ${stored.toLocaleString()} saved to Google Sheets` : ""}`
    }
    // A loop's items don't keep the step's settings (they are the same for every item), so there is no wait to name.
    if (step.nodeType === "DELAY" && step.settings) {
        const wait = describeDelay(toDelayData(step.settings))
        if (step.status === "running") return `Waiting ${wait}`
        if (step.status === "success") return `Waited ${wait}`
    }
    return undefined
}

const count = (amount: number, word: string) => `${amount.toLocaleString()} ${word}${amount === 1 ? "" : "s"}`

/** How many items a loop is going through, from what it noted about itself. */
function listSize(input: unknown) {
    const items = input && typeof input === "object" && "items" in input ? input.items : undefined
    return typeof items === "number" && Number.isFinite(items) ? items : null
}

/** The line under a For each step: how far it has got, or how it went. */
function loopNote(status: StepStatus, total: number | null, items: TimelineItem[]) {
    const done = items.length
    const failed = items.filter((item) => item.status === "failed").length
    const of = total ?? done
    if (status === "running") {
        if (total === null) return done ? `${count(done, "item")} done so far` : undefined
        return done < total ? `Item ${done + 1} of ${total.toLocaleString()}${failed ? `, ${failed} failed so far` : ""}` : undefined
    }
    if (total === 0) return "The list was empty, so no item ran"
    if (status === "success") {
        return failed
            ? `${done - failed} of ${of.toLocaleString()} items finished, ${failed} failed and ${failed === 1 ? "was" : "were"} skipped`
            : `${done} of ${of.toLocaleString()} items finished`
    }
    if (status === "failed" && done) return `Stopped ${items[done - 1].status === "failed" ? "at" : "after"} item ${done} of ${of.toLocaleString()}`
    return undefined
}

/** Every planned node in order, then any recorded step the plan doesn't list; nodes that never started show as "Not run". */
export function buildTimeline(run: { status: string; plan: unknown; steps: RecordedStep[] }): TimelineStep[] {
    const status = run.status as RunStatus
    const plan = (Array.isArray(run.plan) ? run.plan : []) as PlannedNode[]

    // What was recorded, by where it ran: "" is the main path, anything else is one item of a loop.
    const byScope = new Map<string, Map<string, RecordedStep>>()
    for (const step of run.steps) {
        const scope = step.scope ?? ""
        const rows = byScope.get(scope) ?? new Map<string, RecordedStep>()
        rows.set(step.nodeId, step)
        byScope.set(scope, rows)
    }

    // The items each loop went through. A scope is "<scope of the loop>/<loop id>:<number>", the first part left out on the main path.
    const itemScopes = new Map<string, { number: number; scope: string }[]>()
    for (const scope of byScope.keys()) {
        if (!scope) continue
        const cut = scope.lastIndexOf("/")
        const [loopId, number] = scope.slice(cut + 1).split(":")
        if (!loopId || !Number.isInteger(Number(number))) continue
        const key = `${cut === -1 ? "" : scope.slice(0, cut)}\u0000${loopId}`
        itemScopes.set(key, [...(itemScopes.get(key) ?? []), { number: Number(number), scope }])
    }

    // A step with an "on error" path recovers from its own failure, so a failure there doesn't fail an item.
    const recovers = new Set(plan.flatMap((node) => (node.from ?? []).filter((link) => link.output === "error").map((link) => link.node)))

    /** The steps that ran in one place: the main path, or one item of `loop`. */
    const build = (scope: string, loop?: string): TimelineStep[] => {
        const recorded = byScope.get(scope) ?? new Map<string, RecordedStep>()
        const planned = plan.filter((node) => node.loop === loop)
        return [
            ...planned.map((node) => ({ node, step: recorded.get(node.id) })),
            // Steps the plan doesn't list: runs from before it was recorded.
            ...(scope ? [] : [...recorded.values()].filter((step) => !plan.some((node) => node.id === step.nodeId)).map((step) => ({ node: undefined, step }))),
        ].map(({ node, step }): TimelineStep => {
            if (!step) {
                return {
                    nodeId: node!.id,
                    label: node!.label ?? nodeLabel(node!.type),
                    nodeType: node!.type,
                    scope: scope || undefined,
                    status: "skipped",
                    note: whyNotRun(node!, recorded, status),
                }
            }
            const shown: TimelineStep = {
                nodeId: step.nodeId,
                label: step.label,
                nodeType: step.nodeType,
                scope: scope || undefined,
                status: stepStatus(step.status),
                startedAt: step.startedAt.toISOString(),
                completedAt: step.completedAt?.toISOString() ?? null,
                settings: step.settings,
                input: step.input,
                output: step.output,
                error: step.error,
                email: step.email as StoredEmail | null,
                note: stepNote(step),
            }
            if (step.nodeType !== "FOR_EACH") return shown

            const items = (itemScopes.get(`${scope}\u0000${step.nodeId}`) ?? [])
                .sort((a, b) => a.number - b.number)
                .map(({ number, scope: itemScope }): TimelineItem => {
                    const rows = [...(byScope.get(itemScope)?.values() ?? [])]
                    return {
                        number,
                        status: rows.some((row) => row.status === "failed" && !recovers.has(row.nodeId)) ? "failed" : "success",
                        // Everything an item did is recorded together, so its steps share their times.
                        startedAt: rows[0]?.startedAt.toISOString(),
                        completedAt: rows[0]?.completedAt?.toISOString() ?? null,
                        steps: build(itemScope, step.nodeId),
                    }
                })
            const total = listSize(step.input)
            return { ...shown, loop: { total, items }, note: loopNote(shown.status, total, items) ?? shown.note }
        })
    }

    return build("")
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
