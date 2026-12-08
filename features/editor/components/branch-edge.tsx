"use client"

import { BaseEdge, EdgeLabelRenderer, getBezierPath, type EdgeProps } from "@xyflow/react"
import { FALSE_OUTPUT } from "@/features/executions/components/if-else/config"
import { cn } from "@/lib/utils"

/**
 * Edge from an If/Else output. A small True or False tag in the middle says which branch it
 * belongs to, so crossing lines stay readable. Colours match the node's handles.
 */
export function BranchEdge({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, markerEnd, selected, sourceHandleId }: EdgeProps) {
    const [path, labelX, labelY] = getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition })
    const isTrue = sourceHandleId !== FALSE_OUTPUT

    return (
        <>
            <BaseEdge
                id={id}
                path={path}
                markerEnd={markerEnd}
                style={{ stroke: isTrue ? "#10b981" : "#64748b", strokeWidth: selected ? 2 : 1.25, opacity: selected ? 1 : 0.8 }}
            />
            <EdgeLabelRenderer>
                <div
                    className={cn(
                        "nodrag nopan absolute rounded-full border bg-card px-1.5 py-px text-[10px] leading-tight font-semibold shadow-xs",
                        isTrue ? "border-emerald-500/40 text-emerald-700 dark:text-emerald-400" : "border-slate-500/30 text-muted-foreground",
                    )}
                    style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`, pointerEvents: "all" }}
                >
                    {isTrue ? "True" : "False"}
                </div>
            </EdgeLabelRenderer>
        </>
    )
}
