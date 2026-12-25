import { GetStepTools, Inngest } from "inngest"
import type { NodeReport } from "@/features/executions/server/history"

export type WorkflowContext = Record<string, unknown>

export type StepTools = GetStepTools<Inngest.Any>

/** An item a For each loop could not finish. */
export type LoopFailure = {
    /** 1 for the first item. */
    number: number,
    message: string,
    /** The step that failed. */
    step: string,
}

/** How a For each loop went, once every item has been tried. */
export type LoopOutcome = {
    /** Items whose steps all finished, an error path the item's steps took included. */
    succeeded: number,
    failures: LoopFailure[],
    /** For each item that finished: the variables its steps added. */
    results: Record<string, unknown>[],
}

/**
 * Runs the steps connected to a For each node's "Each item" output once per item, one after
 * another. Only the workflow runner can do this, because it knows the whole graph.
 */
export type RunLoop = (options: {
    items: unknown[],
    /** The variable that holds the current item inside the loop. */
    itemName: string,
    /** What happens when an item fails and its steps have no error path of their own. */
    onItemError: "stop" | "continue",
}) => Promise<LoopOutcome>

export interface NodeExecutorParams<TData = Record<string, unknown>>{
    data: TData,
    nodeId: string,
    context: WorkflowContext,
    step: StepTools,
    workflowId: string,
    /** The Inngest run this is part of. */
    runId: string,
    /** The run's history row, if it could be saved. */
    executionId?: string | null,
    /** "" on the main path; in a For each loop, which item this is (see ExecutionStep.scope). */
    scope?: string,
    /**
     * Set when a trigger started the run rather than someone pressing Run: nobody is watching, so a step may
     * wait for something. `since` is when the run was asked for (milliseconds since 1970).
     */
    unattended?: { since: number },
    /** Tells the execution history what the node used (resolved prompt, email sent, ...). */
    report?: (details: NodeReport) => void,
    /**
     * For nodes with several outputs (If/Else): the output handle the run goes on from.
     * Once a node calls it, only connections from that output run next. Nodes that never
     * call it continue down every normal output, as before.
     */
    selectOutput?: (output: string) => void,
    /** For the For each node: runs its "Each item" steps for every item. See inngest/functions.ts. */
    iterate?: RunLoop,
}

export type NodeExecutor<TData = Record<string,unknown>> = (params: NodeExecutorParams<TData>) => Promise<WorkflowContext>
