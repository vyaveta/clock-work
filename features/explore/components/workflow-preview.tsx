"use client"

import { Background, BackgroundVariant, Controls, ReactFlow, ReactFlowProvider, type Edge, type Node } from "@xyflow/react"
import "@xyflow/react/dist/style.css"
import { useMemo } from "react"
import { useTheme } from "next-themes"
import { CanvasPreviewContext } from "@/components/react-flow/canvas-preview"
import { Skeleton } from "@/components/ui/skeleton"
import { nodeComponents } from "@/config/node-components"
import { edgeTypes, withEdgeTypes } from "@/features/editor/lib/edge-types"
import { useIsClient } from "@/hooks/use-is-client"
import { cn } from "@/lib/utils"

/**
 * Each step's name and summary hang below its card, up to 200px wide, and keep their size at any
 * zoom, so fitting only the cards would cut them off at the edges. The room is in screen pixels.
 */
const FIT_VIEW = { padding: { x: "104px", top: "32px", bottom: "88px" }, maxZoom: 1 } as const

/**
 * A workflow's canvas to look at, not edit: the editor's own step cards, read-only. Dragging pans
 * and the buttons zoom, so the mouse wheel still scrolls the page.
 */
export function WorkflowPreview({ nodes, edges, className }: { nodes: Node[]; edges: Edge[]; className?: string }) {
    const isClient = useIsClient()
    const { resolvedTheme } = useTheme()
    const shownEdges = useMemo(() => withEdgeTypes(edges), [edges])

    return (
        <div className={cn("relative overflow-hidden rounded-xl border bg-card", className)}>
            {isClient ? (
                <CanvasPreviewContext.Provider value>
                    <ReactFlowProvider>
                        <ReactFlow
                            defaultNodes={nodes}
                            defaultEdges={shownEdges}
                            nodeTypes={nodeComponents}
                            edgeTypes={edgeTypes}
                            nodesDraggable={false}
                            nodesConnectable={false}
                            nodesFocusable={false}
                            edgesFocusable={false}
                            elementsSelectable={false}
                            deleteKeyCode={null}
                            selectionKeyCode={null}
                            multiSelectionKeyCode={null}
                            zoomOnScroll={false}
                            zoomOnDoubleClick={false}
                            preventScrolling={false}
                            minZoom={0.2}
                            maxZoom={1.5}
                            fitView
                            fitViewOptions={FIT_VIEW}
                            colorMode={resolvedTheme === "dark" ? "dark" : "light"}
                        >
                            <Background variant={BackgroundVariant.Dots} gap={16} size={1} />
                            <Controls showInteractive={false} />
                        </ReactFlow>
                    </ReactFlowProvider>
                </CanvasPreviewContext.Provider>
            ) : (
                <Skeleton className="size-full rounded-none" />
            )}
        </div>
    )
}
