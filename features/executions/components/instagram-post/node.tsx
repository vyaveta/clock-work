"use client"

import { memo, useMemo, useState } from "react"
import { useReactFlow, type Node, type NodeProps } from "@xyflow/react"
import { BaseExecutionNode } from "@/features/executions/components/base-execution-node"
import { getUpstreamVariables } from "@/lib/workflow-variables"
import { InstagramPostDialog } from "./dialog"
import type { InstagramPostData } from "./types"

export const InstagramPostNode = memo((props: NodeProps<Node<Partial<InstagramPostData>>>) => {
    const { setNodes, getNodes, getEdges } = useReactFlow()
    const [open, setOpen] = useState(false)
    const variables = useMemo(() => getUpstreamVariables(props.id, getNodes(), getEdges()), [open, props.id]) // eslint-disable-line react-hooks/exhaustive-deps
    const submit = (values: InstagramPostData) =>
        setNodes((nodes) => nodes.map((node) => node.id === props.id ? { ...node, data: { ...node.data, ...values } } : node))
    const { accountName, mediaType } = props.data

    return (
        <>
            <InstagramPostDialog open={open} onOpenChange={setOpen} onSubmit={submit} defaultValues={props.data} availableVariables={variables} />
            <BaseExecutionNode
                {...props}
                name="Post to Instagram"
                description={accountName ? `${mediaType === "reel" ? "Reel" : "Photo"} · ${accountName}` : "Not configured"}
                Icon="/logos/instagram.svg"
                onSettings={() => setOpen(true)}
                onDoubleClick={() => setOpen(true)}
            />
        </>
    )
})
InstagramPostNode.displayName = "InstagramPostNode"
