import { NonRetriableError } from "inngest";
import { inngest } from "./client";
import prisma from "@/lib/db";
import { topologicalSort } from "./utils";
import { NodeType } from "@/lib/generated/prisma/enums";
import { getExecutor } from "@/features/executions/lib/executor-registry";
import { RunCancelledError, RunStoppedError } from "@/features/executions/lib/run-stopped";
import { ERROR_OUTPUT } from "@/lib/workflow-variables";
import { contextChanges, finishExecution, finishStep, isStopped, noteLoopStart, recordItem, recordSkippedRun, startStep, startWorkflowExecution, type ItemStepResult, type NodeReport } from "@/features/executions/server/history";
import { ExecutionLimitError } from "@/lib/execution-limits";
import { nodeLabel } from "@/features/executions/node-labels";
import { ExecutionStatus } from "@/lib/generated/prisma/enums";
import { EACH_OUTPUT } from "@/features/executions/components/for-each/config";
import type { LoopOutcome, RunLoop, StepTools, WorkflowContext } from "@/features/executions/types";
import { loopBodies, loopOwners } from "./loops";
import { StepMeter, scopeStep } from "./step-scope";

/** Inngest lets one run use this many steps. See https://www.inngest.com/docs/usage-limits/inngest */
const STEP_LIMIT = 1000;
/** Kept free for what comes after a loop: finishing it, the steps behind it, and ending the run. */
const STEP_RESERVE = 80;

/** A loop whose items won't fit in one run. `done` items had run when it was noticed. */
const tooManySteps = (total: number, needed: number, perItem: number, done: number) => new NonRetriableError(
    `For each: ${total.toLocaleString()} items would need about ${needed.toLocaleString()} steps (the steps inside the loop use ${done ? "about" : "at least"} ${perItem} for each item), `
    + `and one run can use at most ${STEP_LIMIT.toLocaleString()}. ${done ? `The loop stopped after item ${done}. ` : "Nothing was run. "}`
    + `Cut the list down, for example with "Only go through the first", or use fewer steps inside the loop.`,
);

/**
 * Where a node runs: on the main path, or inside one item of a For each loop. A loop's steps are
 * run again for every item, so they get step ids of their own (see step-scope.ts) and are
 * recorded in the history per item.
 */
type Frame = {
    step: StepTools;
    /** "" on the main path; in a loop, its id and the item's number ("<loop id>:2"). Saved as ExecutionStep.scope. */
    scope: string;
    /** Set inside a loop: what the item's steps did, written to the history together once the item is done. */
    records?: ItemStepResult[];
};

type NodeResult = { ok: true; context: WorkflowContext; choice?: string } | { ok: false; error: unknown; message: string };

export const executeWorkflow = inngest.createFunction(
    {
        id: "execute-workflow",
        name: "Run workflow",
        triggers: {event: "workflow/execute"},
        // A failed step is retried once, then its "on error" path runs. The default of 4
        // retries with growing waits held fallbacks back for many minutes.
        retries: 1,
},
    async ({event,step: runStep,runId}) => {

        const workflowId = event.data.workflowId

        if(!workflowId) throw new NonRetriableError("workflowId is required")

        // Counts the steps this run uses. A loop checks that its items fit within the limit.
        const meter = new StepMeter()
        const step = scopeStep(runStep, { meter })

        const { triggerNodeId, userId, workflowName, nodes: sortedNodes, connections } = await step.run("prepare-workflow", async () => {

            const workflow = await prisma.workFlow.findUniqueOrThrow({
                where: {
                    id: workflowId
                },
                include: {
                    nodes: true,
                    connections: true,
                    user: { select: { banned: true } },
                }
            })
            // Every trigger (schedule, sheet, RSS, webhook, manual) starts runs here.
            if (workflow.user.banned) {
                throw new NonRetriableError("This workflow's owner is banned, so it doesn't run.")
            }

            const initialData = event.data.initialData as Record<string, unknown> | undefined
            const inferredTriggerType = initialData?.stripe
                ? NodeType.STRIPE_TRIGGER
                : initialData?.googleForm
                    ? NodeType.GOOGLE_FORM_TRIGGER
                    : undefined
            const triggerNodeId = event.data.triggerNodeId ?? workflow.nodes.find((node) =>
                inferredTriggerType ? node.type === inferredTriggerType : node.type === NodeType.MANUAL_TRIGGER,
            )?.id
            if (!triggerNodeId) {
                throw new NonRetriableError("No matching workflow trigger was found")
            }

            const triggerNode = workflow.nodes.find((node) => node.id === triggerNodeId)
            if (!triggerNode) {
                throw new NonRetriableError(`Trigger node "${triggerNodeId}" was not found`)
            }
            if (![
                NodeType.MANUAL_TRIGGER,
                NodeType.INITIAL,
                NodeType.GOOGLE_FORM_TRIGGER,
                NodeType.STRIPE_TRIGGER,
                NodeType.SCHEDULE_TRIGGER,
                NodeType.GOOGLE_SHEETS_TRIGGER,
                NodeType.RSS_TRIGGER,
                NodeType.GMAIL_TRIGGER,
                NodeType.WEBHOOK_TRIGGER,
                NodeType.GITHUB_TRIGGER,
                //@ts-ignore
            ].includes(triggerNode.type as NodeType)) {
                throw new NonRetriableError(`Node "${triggerNodeId}" is not a trigger`)
            }

            // Only run this trigger and nodes downstream of it. Other triggers
            // are independent entry points and must not execute for this event.
            const reachableNodeIds = new Set([triggerNodeId])
            const pendingNodeIds = [triggerNodeId]
            while (pendingNodeIds.length > 0) {
                const currentNodeId = pendingNodeIds.pop()!
                for (const connection of workflow.connections) {
                    if (connection.fromNodeId === currentNodeId && !reachableNodeIds.has(connection.toNodeId)) {
                        reachableNodeIds.add(connection.toNodeId)
                        pendingNodeIds.push(connection.toNodeId)
                    }
                }
            }

            const reachableNodes = workflow.nodes.filter((node) => reachableNodeIds.has(node.id))
            const reachableConnections = workflow.connections.filter((connection) =>
                reachableNodeIds.has(connection.fromNodeId) && reachableNodeIds.has(connection.toNodeId),
            )

            return {
                triggerNodeId,
                userId: workflow.userId,
                workflowName: workflow.name,
                nodes: topologicalSort(reachableNodes, reachableConnections),
                connections: reachableConnections.map(({ fromNodeId, toNodeId, fromOutput }) => ({ fromNodeId, toNodeId, fromOutput })),
            }

        })

        console.info("Workflow execution plan", {
            workflowId,
            nodes: sortedNodes.map((node) => ({ id: node.id, type: node.type })),
        })

        /** One node of the run's plan, as saved by the first step. */
        type PlanNode = (typeof sortedNodes)[number]
        type WalkResult = { ok: true; context: WorkflowContext } | { ok: false; node: PlanNode; error: unknown; message: string }

        //initialize context with any initial data from the trigger
        let context: Record<string,unknown> = event.data.initialData || {}

        // The steps inside each For each loop. They run once per item, inside the loop, and not on the main path.
        const loopIds = sortedNodes.filter((node) => node.type === NodeType.FOR_EACH).map((node) => node.id)
        const owner = loopOwners(loopBodies(loopIds, connections))

        const triggerType = sortedNodes.find((node) => node.id === triggerNodeId)?.type
        // The run is recorded here, and counted toward its owner's execution limits (see
        // lib/execution-limits.ts). When a limit is used up the run is skipped, not failed: nothing
        // is wrong with the workflow, so the run ends here as a plain result and Inngest doesn't retry it.
        const started = await step.run("history-start", async () => {
            try {
                return {
                    executionId: await startWorkflowExecution({
                        runId,
                        userId,
                        workflowId,
                        title: workflowName,
                        triggerType,
                        triggerData: event.data.initialData,
                        plan: sortedNodes.map((node) => ({
                            id: node.id,
                            type: node.type,
                            label: nodeLabel(node.type),
                            // Incoming connections, so the history can say why a step didn't run (e.g. an If/Else took the other branch).
                            from: connections
                                .filter((connection) => connection.toNodeId === node.id)
                                .map((connection) => ({ node: connection.fromNodeId, output: connection.fromOutput })),
                            ...(owner.has(node.id) ? { loop: owner.get(node.id) } : {}),
                        })),
                    }),
                }
            } catch (error) {
                if (!(error instanceof ExecutionLimitError)) throw error
                await recordSkippedRun({ userId, workflowId, title: workflowName, triggerType, error })
                return { skipped: error.message }
            }
        })
        if ("skipped" in started) return { skipped: true, reason: started.skipped }
        const { executionId } = started

        const describe = (node: PlanNode) => ({
            nodeId: node.id,
            nodeType: node.type,
            label: nodeLabel(node.type),
            position: sortedNodes.indexOf(node),
        })

        /** Runs one node and records it. A failure is returned, not thrown, so the caller can follow an error path. */
        const runNode = async (frame: Frame, node: PlanNode, nodeContext: WorkflowContext): Promise<NodeResult> => {
            const executor = getExecutor(node.type as NodeType)
            // On the main path each node is recorded as it starts and as it ends. In a loop the item's nodes are recorded together.
            if (!frame.records) {
                // Also where a run stopped from the app finds out: no step starts after that.
                const stopped = await frame.step.run(`history-step-start-${node.id}`, async () => {
                    if (await isStopped(executionId)) return true
                    await startStep(executionId, {
                        nodeId: node.id,
                        nodeType: node.type,
                        label: nodeLabel(node.type),
                        position: sortedNodes.indexOf(node),
                        settings: node.data,
                    })
                    return false
                })
                if (stopped === true) {
                    const error = new RunCancelledError("The run was stopped.")
                    return { ok: false, error, message: error.message }
                }
            }
            // Executors describe what they used (resolved prompt, email sent) through report().
            let report: NodeReport = {}
            // Set by branching nodes. Replays give the same answer: the If/Else saves its decision in a step.
            const choice: { output?: string } = {}
            const before = nodeContext
            let next: WorkflowContext | undefined
            let failure: { error: unknown; message: string } | undefined
            try {
                next = await executor({
                    data: node.data as Record<string, unknown>,
                    nodeId: node.id,
                    context: nodeContext,
                    step: frame.step,
                    workflowId,
                    executionId,
                    scope: frame.scope,
                    // A trigger hands the run its data; the Run button hands none. So nobody is watching this one.
                    unattended: event.data.initialData ? { since: event.ts ?? 0 } : undefined,
                    report: (details) => { report = { ...report, ...details } },
                    selectOutput: (output) => { choice.output = output },
                    iterate: node.type === NodeType.FOR_EACH ? runLoop(frame, node, nodeContext) : undefined,
                })
            } catch (error) {
                // A For each found the run stopped. The history is closed already, so nothing is recorded.
                if (error instanceof RunCancelledError) return { ok: false, error, message: error.message }
                failure = { error, message: error instanceof Error ? error.message : String(error) }
            }

            if (failure || !next) {
                const message = failure?.message ?? "The step returned nothing"
                if (frame.records) {
                    frame.records.push({ ...describe(node), status: "failed", report, error: message })
                } else {
                    await frame.step.run(`history-step-end-${node.id}`, () => finishStep(executionId, node.id, { status: "failed", report, error: message }))
                }
                return { ok: false, error: failure?.error ?? new Error(message), message }
            }

            // A branching node adds no variables; its output in the history is the branch it took.
            const output = contextChanges(before, next) ?? (choice.output ? { branch: choice.output } : undefined)
            if (frame.records) {
                frame.records.push({ ...describe(node), status: "success", report, output })
            } else {
                await frame.step.run(`history-step-end-${node.id}`, () => finishStep(executionId, node.id, { status: "success", report, output }))
            }
            return { ok: true, context: next, choice: choice.output }
        }

        /**
         * Runs the nodes in `nodes` (already in topological order), but only once a path reaches
         * them, starting from `seeds`: the normal output after success, the "on error" output after a
         * failure, and for a branching node (If/Else, or a loop's "Once complete") only the output it
         * picked. A node joined from several paths runs when any one of them reaches it. Unreached
         * nodes are skipped, and so is everything that can only be reached through them.
         */
        const walk = async (frame: Frame, nodes: PlanNode[], seeds: string[], start: WorkflowContext): Promise<WalkResult> => {
            const reached = new Set(seeds)
            let walked = start
            for (const node of nodes) {
                if (!reached.has(node.id)) continue
                const outgoing = connections.filter((connection) => connection.fromNodeId === node.id)
                const onError = outgoing.filter((connection) => connection.fromOutput === ERROR_OUTPUT)
                const result = await runNode(frame, node, walked)
                if (!result.ok) {
                    // Without a fallback the run fails as before (in a loop: the item fails).
                    if (onError.length === 0 || result.error instanceof RunStoppedError) return { ok: false, node, error: result.error, message: result.message }
                    console.warn("Workflow node failed; following its error path", { workflowId, nodeId: node.id })
                    walked = {
                        ...walked,
                        lastError: {
                            message: result.message,
                            nodeId: node.id,
                            nodeType: node.type,
                        },
                    }
                    for (const connection of onError) reached.add(connection.toNodeId)
                    continue
                }
                walked = result.context
                for (const connection of outgoing) {
                    if (connection.fromOutput === ERROR_OUTPUT) continue
                    if (result.choice !== undefined && connection.fromOutput !== result.choice) continue
                    reached.add(connection.toNodeId)
                }
            }
            return { ok: true, context: walked }
        }

        /**
         * Gives a For each node what it needs to run its "Each item" steps once per item, one item
         * after another. Each item starts from the data the loop received, plus the item and `loop`
         * (its position), so nothing leaks from one item into the next.
         */
        const runLoop = (frame: Frame, loop: PlanNode, loopContext: WorkflowContext): RunLoop => async ({ items, itemName, onItemError }) => {
            const entry = connections
                .filter((connection) => connection.fromNodeId === loop.id && connection.fromOutput === EACH_OUTPUT)
                .map((connection) => connection.toNodeId)
            const body = sortedNodes.filter((node) => owner.get(node.id) === loop.id)
            if (!entry.length) {
                throw new NonRetriableError("For each: nothing is connected to \"Each item\", so there is nothing to repeat. Connect the steps to run for every item.")
            }
            if (!body.length) {
                throw new NonRetriableError("For each: the steps on \"Each item\" are also connected to \"Once complete\", so there is nothing left to repeat.")
            }

            const total = items.length
            const outcome: LoopOutcome = { succeeded: 0, failures: [], results: [] }
            if (!total) return outcome

            // Every item takes at least one step for each node that runs for all of them (the first nodes, and what
            // follows them with no choice or error path in between; Modify has no step of its own, so it isn't
            // counted), plus one for the record of what it did. A list
            // that can't fit even that is refused before anything is sent. Later, the first item shows what an item
            // really takes. The first item also publishes two status messages per node (loading and done).
            const inBody = new Set(body.map((node) => node.id))
            const certain = new Set(entry.filter((id) => inBody.has(id)))
            for (const node of body) {
                if (!certain.has(node.id) || node.type === NodeType.IF_ELSE || node.type === NodeType.FOR_EACH || node.type === NodeType.APPROVAL) continue
                for (const connection of connections) {
                    if (connection.fromNodeId === node.id && connection.fromOutput !== ERROR_OUTPUT && inBody.has(connection.toNodeId)) certain.add(connection.toNodeId)
                }
            }
            // Its status messages on the first item are steps, though, so `certain.size` still counts it below.
            const typeOf = new Map(body.map((node) => [node.id, node.type]))
            const leastPerItem = 1 + [...certain].filter((id) => typeOf.get(id) !== NodeType.MODIFY).length
            const least = meter.total + 2 * certain.size + total * leastPerItem + STEP_RESERVE
            if (least > STEP_LIMIT) throw tooManySteps(total, least, leastPerItem, 0)

            // When an item started, for the durations in the history. The first is saved in a step so replays agree with it.
            // The history also learns how long the list is, so the loop can show its progress while it runs (a loop
            // inside another loop's item isn't recorded until that item is done).
            let itemStart = await frame.step.run(`${loop.id}-loop-start`, async () => {
                if (!frame.records) await noteLoopStart(executionId, loop.id, { items: total })
                return Date.now()
            })
            // The most steps the loop's own steps have used for one item.
            let perItem = 0

            for (const [index, item] of items.entries()) {
                const number = index + 1
                const scope = `${frame.scope ? `${frame.scope}/` : ""}${loop.id}:${number}`
                // Every item's steps get their own ids. After the first item the live status messages stop, to save steps.
                const itemStep = scopeStep(frame.step, { prefix: `${loop.id}:${number}:`, quiet: index > 0 })
                const records: ItemStepResult[] = []
                const stepsBefore = meter.total
                const publishesBefore = meter.publishes
                const waitsBefore = meter.waits
                const itemContext: WorkflowContext = {
                    ...loopContext,
                    [itemName]: item,
                    loop: { index, number, total, first: index === 0, last: number === total },
                }

                const result = await walk({ step: itemStep, scope, records }, body, entry, itemContext)
                // A loop inside this one found the run stopped.
                if (!result.ok && result.error instanceof RunCancelledError) throw result.error

                // What the item's steps did goes to the history in one step, not two per node.
                const recorded = await itemStep.run("history", async () => {
                    const at = await recordItem(executionId, { scope, startedAt: itemStart, steps: records })
                    return await isStopped(executionId) ? "stopped" as const : at
                })
                if (recorded === "stopped") throw new RunCancelledError("The run was stopped.")
                itemStart = recorded

                if (result.ok) {
                    outcome.succeeded += 1
                    outcome.results.push(contextChanges(itemContext, result.context) ?? {})
                } else {
                    const failedStep = nodeLabel(result.node.type)
                    outcome.failures.push({ number, message: result.message, step: failedStep })
                    const stopped = result.error instanceof RunStoppedError
                    if (onItemError === "stop" || stopped) {
                        // Some nodes (Modify, Delay, If/Else, Approval) begin their message with their own name, which "failed at …" already says.
                        const reason = result.message.startsWith(`${failedStep}: `) ? result.message.slice(failedStep.length + 2) : result.message
                        const Failure = stopped ? RunStoppedError : NonRetriableError
                        throw new Failure(`Item ${number} of ${total} failed at ${failedStep}: ${reason}`)
                    }
                }

                // One run can only hold so many steps. Better to stop now, with a clear reason, than to
                // be cut off in the middle of the list. The first item's status messages aren't counted: later items have none.
                // Steps spent waiting (for the job search computer) aren't what an item normally takes either.
                perItem = Math.max(perItem, meter.total - stepsBefore - (meter.waits - waitsBefore) - (index === 0 ? meter.publishes - publishesBefore : 0))
                const left = total - number
                const projected = meter.total + left * perItem + STEP_RESERVE
                if (left > 0 && projected > STEP_LIMIT) throw tooManySteps(total, projected, perItem, number)
            }
            return outcome
        }

        let failedNodeId: string | undefined
        try {
            // Nodes inside a loop run in their loop, once per item, so the main path leaves them out.
            const main = await walk(
                { step, scope: "" },
                sortedNodes.filter((node) => !owner.has(node.id)),
                [triggerNodeId],
                context,
            )
            if (!main.ok) {
                // Stopped from the app: that closed the history, and there is nothing to retry or report.
                if (main.error instanceof RunCancelledError) return { workflowId, stopped: true }
                failedNodeId = main.node.id
                throw main.error
            }
            context = main.context
        } catch (error) {
            await step.run("history-failed", () => finishExecution(runId, {
                status: ExecutionStatus.FAILED,
                error: error instanceof Error ? error.message : String(error),
                errorNodeId: failedNodeId,
            }))
            throw error
        }
        await step.run("history-finish", () => finishExecution(runId, { status: ExecutionStatus.SUCCESS }))

        return {
            workflowId,
            result: context,
        }

    }
)
