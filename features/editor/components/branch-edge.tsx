"use client"

import { BaseEdge, EdgeLabelRenderer, getBezierPath, type EdgeProps } from "@xyflow/react"
import { FALSE_OUTPUT, TRUE_OUTPUT } from "@/features/executions/components/if-else/config"
import { DONE_OUTPUT, EACH_OUTPUT } from "@/features/executions/components/for-each/config"
import { APPROVED_OUTPUT, REJECTED_OUTPUT } from "@/features/executions/components/approval/config"
import { cn } from "@/lib/utils"

type Look = { label: string; stroke: string; tag: string }

const TRUE: Look = { label: "True", stroke: "#10b981", tag: "border-emerald-500/40 text-emerald-700 dark:text-emerald-400" }

/** The tag and colour of each named output. They match the node's handles (see base-execution-node.tsx). */
const LOOKS: Record<string, Look> = {
    [TRUE_OUTPUT]: TRUE,
    [FALSE_OUTPUT]: { label: "False", stroke: "#64748b", tag: "border-slate-500/30 text-muted-foreground" },
    [EACH_OUTPUT]: { label: "Each item", stroke: "#8b5cf6", tag: "border-violet-500/40 text-violet-700 dark:text-violet-400" },
    [DONE_OUTPUT]: { label: "Once complete", stroke: "#10b981", tag: "border-emerald-500/40 text-emerald-700 dark:text-emerald-400" },
    [APPROVED_OUTPUT]: { label: "Approved", stroke: "#10b981", tag: "border-emerald-500/40 text-emerald-700 dark:text-emerald-400" },
    [REJECTED_OUTPUT]: { label: "Rejected", stroke: "#64748b", tag: "border-slate-500/30 text-muted-foreground" },
}

/**
 * Edge from a node with named outputs: an If/Else (True, False), a For each (Each item, Once
 * complete) or an Approval (Approved, Rejected). A small tag in the middle says which output it
 * belongs to, so crossing lines stay readable.
 */
export function BranchEdge({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, markerEnd, selected, sourceHandleId }: EdgeProps) {
    const [path, labelX, labelY] = getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition })
    const look = (sourceHandleId && LOOKS[sourceHandleId]) || TRUE

    return (
        <>
            <BaseEdge
                id={id}
                path={path}
                markerEnd={markerEnd}
                style={{ stroke: look.stroke, strokeWidth: selected ? 2 : 1.25, opacity: selected ? 1 : 0.8 }}
            />
            <EdgeLabelRenderer>
                <div
                    className={cn(
                        "nodrag nopan absolute rounded-full border bg-card px-1.5 py-px text-[10px] leading-tight font-semibold whitespace-nowrap shadow-xs",
                        look.tag,
                    )}
                    style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`, pointerEvents: "all" }}
                >
                    {look.label}
                </div>
            </EdgeLabelRenderer>
        </>
    )
}
