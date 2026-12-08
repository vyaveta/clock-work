import { AlertTriangleIcon, CircleAlertIcon } from "lucide-react"
import type { RunStatus } from "./meta"

/**
 * The banner above a run's steps: red when the run failed, amber when it finished after a step
 * failed and the run went on down that step's error path. Nothing for other runs.
 */
export function RunAlerts({ status, error, failedNode, failedSteps }: {
    status: RunStatus
    error: string | null
    /** The step that stopped the run, when known. */
    failedNode?: { label: string; error?: string | null }
    /** Every step that failed, including ones the run recovered from. */
    failedSteps: { label: string }[]
}) {
    if (status === "FAILED") {
        return (
            <div className="flex gap-3 rounded-xl border border-destructive/25 bg-destructive/5 px-4 py-3.5">
                <CircleAlertIcon className="mt-0.5 size-5 shrink-0 text-destructive" />
                <div className="min-w-0">
                    <p className="font-medium text-destructive">{failedNode ? `${failedNode.label} failed` : "This run failed"}</p>
                    <p className="mt-0.5 text-sm break-words text-destructive/90">{error ?? failedNode?.error ?? "No error message was recorded."}</p>
                </div>
            </div>
        )
    }
    if (status === "SUCCESS" && failedSteps.length > 0) {
        return (
            <div className="flex gap-3 rounded-xl border border-amber-500/30 bg-amber-500/8 px-4 py-3.5">
                <AlertTriangleIcon className="mt-0.5 size-5 shrink-0 text-amber-600 dark:text-amber-400" />
                <div>
                    <p className="font-medium text-amber-800 dark:text-amber-300">Finished after a failure</p>
                    <p className="mt-0.5 text-sm text-amber-800/90 dark:text-amber-300/90">
                        {failedSteps.map((step) => step.label).join(", ")} failed, and the run continued on its error path.
                    </p>
                </div>
            </div>
        )
    }
    return null
}
