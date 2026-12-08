import { GetStepTools, Inngest } from "inngest"
import type { NodeReport } from "@/features/executions/server/history"

export type WorkflowContext = Record<string, unknown>

export type StepTools = GetStepTools<Inngest.Any>

export interface NodeExecutorParams<TData = Record<string, unknown>>{
    data: TData,
    nodeId: string,
    context: WorkflowContext,
    step: StepTools,
    workflowId: string,
    /** Tells the execution history what the node used (resolved prompt, email sent, ...). */
    report?: (details: NodeReport) => void,
    /**
     * For nodes with several outputs (If/Else): the output handle the run goes on from.
     * Once a node calls it, only connections from that output run next. Nodes that never
     * call it continue down every normal output, as before.
     */
    selectOutput?: (output: string) => void,
}

export type NodeExecutor<TData = Record<string,unknown>> = (params: NodeExecutorParams<TData>) => Promise<WorkflowContext>
