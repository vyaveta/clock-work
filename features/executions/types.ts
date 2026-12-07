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
}

export type NodeExecutor<TData = Record<string,unknown>> = (params: NodeExecutorParams<TData>) => Promise<WorkflowContext>
