"use client"

import type { ComponentProps } from "react"
import { SquareIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useStopRun } from "@/features/executions/hooks/use-workflow-runs"

/** Stops a run that is going. It doesn't ask "are you sure?": whoever presses it wants the run to end now. */
export function StopRunButton({ runId, size, className }: { runId: string; size?: ComponentProps<typeof Button>["size"]; className?: string }) {
    const stop = useStopRun()
    // Still "stopping" until the history says otherwise, so it can't be pressed twice.
    const stopping = stop.variables?.id === runId && (stop.isPending || stop.isSuccess)
    return (
        <Button type="button" variant="destructive" size={size} className={className} disabled={stopping} onClick={() => stop.mutate({ id: runId })}>
            <SquareIcon className="size-3.5 fill-current" />
            {stopping ? "Stopping…" : "Stop run"}
        </Button>
    )
}
