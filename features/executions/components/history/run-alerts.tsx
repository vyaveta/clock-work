import { AlertTriangleIcon, BanIcon, CircleAlertIcon } from "lucide-react"
import type { RunStatus } from "./meta"

/** A For each loop that skipped items because they failed, and how many. */
export type SkippedItems = { label: string; failed: number; total: number | null }

/**
 * The banner above a run's steps: red when the run failed, amber when it finished after a step
 * failed and the run went on down that step's error path, or after a loop skipped failed items.
 * Nothing for other runs.
 */
export function RunAlerts({ status, error, failedNode, failedSteps, skippedItems = [] }: {
    status: RunStatus
    error: string | null
    /** The step that stopped the run, when known. */
    failedNode?: { label: string; error?: string | null }
    /** Every step on the main path that failed, including ones the run recovered from. */
    failedSteps: { label: string }[]
    /** Loops that carried on after items failed. */
    skippedItems?: SkippedItems[]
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
    // A run that was skipped or stopped on purpose says why, for example that its owner reached an execution limit.
    // The plain "The run was cancelled." of a run stopped from the dashboard adds nothing to the badge.
    if (status === "CANCELLED" && error && error !== "The run was cancelled.") {
        return (
            <div className="flex gap-3 rounded-xl border bg-muted/40 px-4 py-3.5">
                <BanIcon className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
                <div className="min-w-0">
                    <p className="font-medium">Cancelled</p>
                    <p className="mt-0.5 text-sm break-words text-muted-foreground">{error}</p>
                </div>
            </div>
        )
    }
    if (status === "SUCCESS" && (failedSteps.length > 0 || skippedItems.length > 0)) {
        return (
            <div className="flex gap-3 rounded-xl border border-amber-500/30 bg-amber-500/8 px-4 py-3.5">
                <AlertTriangleIcon className="mt-0.5 size-5 shrink-0 text-amber-600 dark:text-amber-400" />
                <div className="space-y-2">
                    {failedSteps.length > 0 && (
                        <div>
                            <p className="font-medium text-amber-800 dark:text-amber-300">Finished after a failure</p>
                            <p className="mt-0.5 text-sm text-amber-800/90 dark:text-amber-300/90">
                                {failedSteps.map((step) => step.label).join(", ")} failed, and the run continued on its error path.
                            </p>
                        </div>
                    )}
                    {skippedItems.length > 0 && (
                        <div>
                            <p className="font-medium text-amber-800 dark:text-amber-300">Some items failed</p>
                            {skippedItems.map((loop) => (
                                <p key={loop.label} className="mt-0.5 text-sm text-amber-800/90 dark:text-amber-300/90">
                                    {`${loop.label}: ${loop.failed.toLocaleString()}${loop.total ? ` of ${loop.total.toLocaleString()}` : ""} ${loop.failed === 1 ? "item" : "items"} failed and ${loop.failed === 1 ? "was" : "were"} skipped. Open the loop's failed items below to see why.`}
                                </p>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        )
    }
    return null
}

/** Loops among a run's main-path steps that skipped failed items. */
export function skippedItemsOf(steps: { label: string; loop?: { total: number | null; items: { status: string }[] } }[]): SkippedItems[] {
    return steps.flatMap((step) => {
        const failed = step.loop?.items.filter((item) => item.status === "failed").length ?? 0
        return step.loop && failed > 0 ? [{ label: step.label, failed, total: step.loop.total }] : []
    })
}
