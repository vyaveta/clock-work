"use client"

import { memo, useMemo, useState } from "react"
import { useReactFlow, type Node, type NodeProps } from "@xyflow/react"
import { BaseExecutionNode } from "@/features/executions/components/base-execution-node"
import { getUpstreamVariables } from "@/lib/workflow-variables"
import { describeGoogleDrive, toGoogleDriveData, type GoogleDriveData } from "./config"
import { GoogleDriveDialog } from "./dialog"

export const GoogleDriveNode = memo((props: NodeProps<Node<Partial<GoogleDriveData>>>) => {
    const { setNodes, getNodes, getEdges } = useReactFlow()
    const [open, setOpen] = useState(false)
    const variables = useMemo(() => getUpstreamVariables(props.id, getNodes(), getEdges()), [open, props.id]) // eslint-disable-line react-hooks/exhaustive-deps
    const config = toGoogleDriveData(props.data)

    return (
        <>
            <GoogleDriveDialog
                open={open}
                onOpenChange={setOpen}
                value={config}
                variables={variables}
                onSave={(next) => setNodes((nodes) => nodes.map((node) => node.id === props.id ? { ...node, data: { ...node.data, ...next } } : node))}
            />
            <BaseExecutionNode
                {...props}
                name="Google Drive"
                description={props.data.operation ? describeGoogleDrive(config) || "Double-click to set up" : "Double-click to set up"}
                Icon="/logos/googledrive.svg"
                onSettings={() => setOpen(true)}
                onDoubleClick={() => setOpen(true)}
            />
        </>
    )
})
GoogleDriveNode.displayName = "GoogleDriveNode"
