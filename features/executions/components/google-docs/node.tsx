"use client"

import { memo, useMemo, useState } from "react"
import { useReactFlow, type Node, type NodeProps } from "@xyflow/react"
import { BaseExecutionNode } from "@/features/executions/components/base-execution-node"
import { getUpstreamVariables } from "@/lib/workflow-variables"
import { describeGoogleDocs, toGoogleDocsData, type GoogleDocsData } from "./config"
import { GoogleDocsDialog } from "./dialog"

export const GoogleDocsNode = memo((props: NodeProps<Node<Partial<GoogleDocsData>>>) => {
    const { setNodes, getNodes, getEdges } = useReactFlow()
    const [open, setOpen] = useState(false)
    const variables = useMemo(() => getUpstreamVariables(props.id, getNodes(), getEdges()), [open, props.id]) // eslint-disable-line react-hooks/exhaustive-deps
    const config = toGoogleDocsData(props.data)

    return (
        <>
            <GoogleDocsDialog
                open={open}
                onOpenChange={setOpen}
                value={config}
                variables={variables}
                onSave={(next) => setNodes((nodes) => nodes.map((node) => node.id === props.id ? { ...node, data: { ...node.data, ...next } } : node))}
            />
            <BaseExecutionNode
                {...props}
                name="Google Docs"
                description={props.data.operation ? describeGoogleDocs(config) : "Double-click to set up"}
                Icon="/logos/googledocs.svg"
                onSettings={() => setOpen(true)}
                onDoubleClick={() => setOpen(true)}
            />
        </>
    )
})
GoogleDocsNode.displayName = "GoogleDocsNode"
