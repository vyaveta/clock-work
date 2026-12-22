"use client"

import { memo, useMemo, useState } from "react"
import { useReactFlow, type Node, type NodeProps } from "@xyflow/react"
import { BaseExecutionNode } from "@/features/executions/components/base-execution-node"
import { getUpstreamVariables } from "@/lib/workflow-variables"
import { describeNotion, toNotionData, type NotionData } from "./config"
import { NotionDialog } from "./dialog"

export const NotionNode = memo((props: NodeProps<Node<Partial<NotionData>>>) => {
    const { setNodes, getNodes, getEdges } = useReactFlow()
    const [open, setOpen] = useState(false)
    const variables = useMemo(() => getUpstreamVariables(props.id, getNodes(), getEdges()), [open, props.id]) // eslint-disable-line react-hooks/exhaustive-deps
    const config = toNotionData(props.data)

    return (
        <>
            <NotionDialog
                open={open}
                onOpenChange={setOpen}
                value={config}
                variables={variables}
                onSave={(next) => setNodes((nodes) => nodes.map((node) => node.id === props.id ? { ...node, data: { ...node.data, ...next } } : node))}
            />
            <BaseExecutionNode
                {...props}
                name="Notion"
                description={describeNotion(config)}
                Icon="/logos/notion.svg"
                onSettings={() => setOpen(true)}
                onDoubleClick={() => setOpen(true)}
            />
        </>
    )
})
NotionNode.displayName = "NotionNode"
