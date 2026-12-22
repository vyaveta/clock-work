"use client"

import { StopRunButton } from "@/features/executions/components/history/stop-run-button"
import { useLiveRun } from "@/features/executions/hooks/use-workflow-runs"
import { cn } from "@/lib/utils"
import ExecuteWorkflowButton from "./execute-workflow-button"

/**
 * The buttons at the bottom of the canvas: run the workflow, and stop its latest run while that is going, however
 * it was started. It reads the run the console already keeps up to date, so only these buttons redraw with it.
 */
export function RunControls({ workflowId, manualTriggerId }: { workflowId: string; manualTriggerId?: string }) {
    const { run } = useLiveRun(workflowId, { watch: false })
    return (
        <div className="relative flex">
            {/*
              * Stop goes to the left of Execute, outside the flow: Execute then never slides under the pointer as a run
              * starts or ends, and the messages in the bottom right corner don't cover Stop. The button's red is
              * see-through, so it gets the page's own colour behind it and not the canvas pattern.
              */}
            {run?.status === "RUNNING" && (
                <div className={cn("w-max rounded-lg bg-background", manualTriggerId && "absolute top-0 right-full mr-2")}>
                    <StopRunButton runId={run.id} size="lg" />
                </div>
            )}
            {manualTriggerId && <ExecuteWorkflowButton workflow_id={workflowId} trigger_node_id={manualTriggerId} />}
        </div>
    )
}
