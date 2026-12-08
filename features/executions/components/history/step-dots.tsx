import { cn } from "@/lib/utils"
import { STEP_STATUS, stepStatus } from "./meta"

/** One dot per node that ran, coloured by how it ended. */
export function StepDots({ steps, max = 10 }: { steps: { nodeId: string; label: string; status: string }[]; max?: number }) {
    if (!steps.length) return <span className="text-xs text-muted-foreground">No steps yet</span>
    const shown = steps.slice(0, max)
    return (
        <div className="flex items-center gap-1" aria-label={`${steps.length} steps`}>
            {shown.map((step) => (
                <span key={step.nodeId} title={`${step.label}: ${STEP_STATUS[stepStatus(step.status)].label}`} className={cn("size-2 rounded-full", STEP_STATUS[stepStatus(step.status)].dot)} />
            ))}
            {steps.length > shown.length && <span className="ml-0.5 text-xs text-muted-foreground">+{steps.length - shown.length}</span>}
        </div>
    )
}
