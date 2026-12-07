"use client"

import { BaseEdge, EdgeLabelRenderer, getBezierPath, type EdgeProps } from "@xyflow/react"
import { TriangleAlertIcon } from "lucide-react"

/** Edge from a node's red "on error" handle: a quiet dashed line with a small chip in the middle. */
export function ErrorEdge({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, markerEnd, selected }: EdgeProps) {
    const [path, labelX, labelY] = getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition })

    return (
        <>
            <BaseEdge
                id={id}
                path={path}
                markerEnd={markerEnd}
                style={{ stroke: "var(--destructive)", strokeWidth: selected ? 2 : 1.25, strokeDasharray: "4 4", opacity: selected ? 1 : 0.65 }}
            />
            <EdgeLabelRenderer>
                {/* A small icon badge instead of text, so it never outgrows the nodes; hover shows "On error". */}
                <div
                    title="On error"
                    className="nodrag nopan absolute flex size-4 items-center justify-center rounded-full border border-destructive/30 bg-card text-destructive shadow-xs"
                    style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`, pointerEvents: "all" }}
                >
                    <TriangleAlertIcon className="size-2.5" strokeWidth={2.5} />
                </div>
            </EdgeLabelRenderer>
        </>
    )
}
