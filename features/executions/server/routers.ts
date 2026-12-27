import { TRPCError } from "@trpc/server"
import z from "zod"
import { createTRPCRouter, pageProcedure, protectedProcedure } from "@/trpc/init"
import { getExecutionUsage } from "@/lib/execution-limits"
import { healPlan } from "@/lib/billing"
import { triggerText } from "@/features/executions/components/history/meta"
import { buildTimeline, previewOutput } from "@/features/executions/lib/timeline"
import { getExecutionDetail, getLatestWorkflowRun, getWorkflowRuns, type ExecutionDetail } from "./queries"
import { stopRun } from "./stop"

/**
 * Run history for the workflow editor: its run list, one run in full, and the newest run for
 * the live console. Every query is limited to the signed-in user's own runs.
 */

/** The run without its steps. The trigger's data stays on the server; only its one-line description goes out. */
type RunRow = Pick<ExecutionDetail,
    "id" | "title" | "status" | "triggerType" | "triggerData" | "error" | "errorNodeId" | "emailCount" | "startedAt" | "completedAt" | "workflow">

const runSummary = (execution: RunRow) => ({
    id: execution.id,
    title: execution.title,
    status: execution.status,
    triggerType: execution.triggerType,
    trigger: triggerText(execution.triggerType, execution.triggerData),
    error: execution.error,
    errorNodeId: execution.errorNodeId,
    emailCount: execution.emailCount,
    startedAt: execution.startedAt,
    completedAt: execution.completedAt,
    workflow: execution.workflow,
})

export const executionsRouter = createTRPCRouter({
    /**
     * How many runs the signed-in user has started today and this month, and the limits they are counted against.
     * An account that has just run out of Pro is first checked against Polar (rarely, and never for long): a renewal
     * whose message was lost would otherwise take its Pro limits away.
     */
    usage: protectedProcedure.query(async ({ ctx }) => {
        await healPlan(ctx.auth.user.id);
        return getExecutionUsage(ctx.auth.user.id);
    }),

    /** The latest runs of one workflow, newest first, and how many runs ended each way. */
    workflowRuns: pageProcedure("/executions", "/workflows")
        .input(z.object({ workflowId: z.string(), limit: z.number().int().min(1).max(50).default(20) }))
        .query(async ({ ctx, input }) => {
            const { items, counts, total } = await getWorkflowRuns(ctx.auth.user.id, input.workflowId, input.limit)
            return {
                total,
                counts,
                items: items.map(({ triggerData, ...item }) => ({ ...item, trigger: triggerText(item.triggerType, triggerData) })),
            }
        }),

    /** One run with every step and its data, as the run page shows it. */
    detail: pageProcedure("/executions", "/workflows")
        .input(z.object({ id: z.string() }))
        .query(async ({ ctx, input }) => {
            const execution = await getExecutionDetail(ctx.auth.user.id, input.id)
            if (!execution) throw new TRPCError({ code: "NOT_FOUND", message: "This run doesn't exist, or it isn't yours." })
            return { ...runSummary(execution), steps: buildTimeline(execution) }
        }),

    /** Stops a run that is still going. The step it is in the middle of can't be cut off; nothing after it starts. */
    stop: pageProcedure("/executions", "/workflows")
        .input(z.object({ id: z.string() }))
        .mutation(async ({ ctx, input }) => {
            const outcome = await stopRun(ctx.auth.user.id, input.id)
            if (!outcome) throw new TRPCError({ code: "NOT_FOUND", message: "This run doesn't exist, or it isn't yours." })
            return outcome
        }),

    /**
     * The newest run of a workflow, for the live console. It is read every second while a run
     * is going, so each step comes with a one-line preview of what it added, not all of its data.
     */
    live: pageProcedure("/executions", "/workflows")
        .input(z.object({ workflowId: z.string() }))
        .query(async ({ ctx, input }) => {
            const execution = await getLatestWorkflowRun(ctx.auth.user.id, input.workflowId)
            if (!execution) return null
            return {
                ...runSummary(execution),
                steps: buildTimeline(execution).map((step) => ({
                    nodeId: step.nodeId,
                    label: step.label,
                    nodeType: step.nodeType,
                    status: step.status,
                    startedAt: step.startedAt ?? null,
                    completedAt: step.completedAt ?? null,
                    error: step.error ?? null,
                    note: step.note ?? null,
                    // For each: how far it has got, for the progress the loop's step shows on the canvas.
                    loop: step.loop
                        ? { total: step.loop.total, done: step.loop.items.length, failed: step.loop.items.filter((item) => item.status === "failed").length }
                        : null,
                    email: step.email?.to ? { to: step.email.to, sent: step.email.sent === true } : null,
                    result: previewOutput(step.output),
                })),
            }
        }),
})
