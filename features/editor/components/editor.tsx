"use client"

import { ErrorState } from "@/components/error/error-state"
import { LoadingView } from "@/components/layout/entity-components"
import { nodeComponents } from "@/config/node-components"
import { useSuspenseWorkflow } from "@/features/workflows/hooks/use-workflows"
import { Background, BackgroundVariant, Controls, MiniMap, Panel, ReactFlow, addEdge, applyEdgeChanges, applyNodeChanges, type Connection, type Edge, type EdgeChange, type Node, type NodeChange } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react'
import { AddNodeButton } from "./add-node-button"
import { useSetAtom } from "jotai"
import { editorAtom, editorDirtyAtom } from "@/store/atoms"
import { NodeType } from "@/lib/generated/prisma/enums"
import ExecuteWorkflowButton from "./execute-workflow-button"
import { useTheme } from "next-themes"
import { usePreferences } from "@/features/settings/hooks/use-preferences"
import { graphKey } from "@/features/editor/lib/graph-key"
import { edgeTypes, withEdgeTypes } from "@/features/editor/lib/edge-types"
import { ExecutionConsole } from "./execution-console"
import { UnsavedChangesGuard } from "./unsaved-changes-guard"

const SNAP_GRID: [number, number] = [16, 16]
// Settings → Canvas background. Grid snapping uses the same 16px spacing, so nodes line up with the pattern.
const BACKGROUNDS = {
    dots: { variant: BackgroundVariant.Dots, gap: 16, size: 1 },
    lines: { variant: BackgroundVariant.Lines, gap: 16, size: 1 },
} as const

export const EditorLoading = () => {
    return <LoadingView message="loading editor..." />
}

export const EditorError = () => {
    return <ErrorState fill title="The editor could not be loaded" />
}

export const Editor = ({ workflowId }: { workflowId: string }) => {

    const { data: workflow } = useSuspenseWorkflow(workflowId)

    const setEditor = useSetAtom(editorAtom)
    // Canvas controls and minimap follow the app's light/dark switch.
    // The theme is only known in the browser, so it is applied after mount to keep hydration in sync.
    const { resolvedTheme } = useTheme()
    const [mounted, setMounted] = useState(false)
    useEffect(() => setMounted(true), [])

    const { snapToGrid, minimap, canvasBackground } = usePreferences()
    const background = canvasBackground === "none" ? null : BACKGROUNDS[canvasBackground]

    const [nodes, setNodes] = useState<Node[]>(workflow.nodes);
    const [edges, setEdges] = useState<Edge[]>(workflow.edges);

    const onNodesChange = useCallback((changes: NodeChange[]) => setNodes((nodesSnapshot) => applyNodeChanges(changes, nodesSnapshot)), []);
    const onEdgesChange = useCallback((changes: EdgeChange[]) => setEdges((edgesSnapshot) => applyEdgeChanges(changes, edgesSnapshot)), []);
    const onConnect = useCallback((params: Connection) => setEdges((edgesSnapshot) => addEdge(params, edgesSnapshot)), []);

    // Unsaved changes: the canvas differs from the saved workflow, which is read again after every save.
    // Worked out from deferred copies, so dragging a node never waits on it.
    const setDirty = useSetAtom(editorDirtyAtom)
    const savedKey = useMemo(() => graphKey(workflow.nodes, workflow.edges), [workflow.nodes, workflow.edges])
    const currentNodes = useDeferredValue(nodes)
    const currentEdges = useDeferredValue(edges)
    const currentKey = useMemo(() => graphKey(currentNodes, currentEdges), [currentNodes, currentEdges])
    const dirty = currentKey !== savedKey
    useEffect(() => {
        setDirty(dirty)
    }, [dirty, setDirty])
    useEffect(() => () => setDirty(false), [setDirty])

    const shownEdges = useMemo(() => withEdgeTypes(edges), [edges])

    const manualTrigger = useMemo(() => {
        return nodes.find((node) => node.type === NodeType.MANUAL_TRIGGER)
    }, [nodes])

    return (
        <div className="flex size-full flex-col">
            <div className="relative min-h-0 flex-1">
                <ReactFlow
                    nodes={nodes}
                    edges={shownEdges}
                    onNodesChange={onNodesChange}
                    onEdgesChange={onEdgesChange}
                    onConnect={onConnect}
                    nodeTypes={nodeComponents}
                    edgeTypes={edgeTypes}
                    onInit={setEditor}
                    snapGrid={SNAP_GRID}
                    snapToGrid={snapToGrid}
                    panOnScroll
                    panOnDrag={false}
                    selectionOnDrag
                    fitView
                    colorMode={mounted && resolvedTheme === "dark" ? "dark" : "light"}
                >
                    {background && <Background variant={background.variant} gap={background.gap} size={background.size} />}
                    <Controls />
                    {minimap && <MiniMap />}
                    <Panel position="top-right">
                        <AddNodeButton />
                    </Panel>
                    {
                        manualTrigger && (
                            <Panel position="bottom-center" className=''>
                                <ExecuteWorkflowButton workflow_id={workflowId} trigger_node_id={manualTrigger.id} />
                            </Panel>
                        )
                    }
                </ReactFlow>
            </div>
            <ExecutionConsole workflowId={workflowId} />
            <UnsavedChangesGuard workflowId={workflowId} />
        </div>
    )
}

