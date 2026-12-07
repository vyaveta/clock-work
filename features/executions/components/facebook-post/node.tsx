"use client"

import { memo, useMemo, useState } from "react"
import { useReactFlow, type Node, type NodeProps } from "@xyflow/react"
import { BaseExecutionNode } from "@/features/executions/components/base-execution-node"
import { getUpstreamVariables } from "@/lib/workflow-variables"
import { FacebookPostDialog } from "./dialog"
import type { FacebookPostData } from "./types"

export const FacebookPostNode = memo((props: NodeProps<Node<Partial<FacebookPostData>>>) => {
    const { setNodes, getNodes, getEdges } = useReactFlow()
    const [open, setOpen] = useState(false)
    const variables = useMemo(() => getUpstreamVariables(props.id, getNodes(), getEdges()), [open, props.id]) // eslint-disable-line react-hooks/exhaustive-deps
    const submit = (values: FacebookPostData) =>
        setNodes((nodes) => nodes.map((node) => node.id === props.id ? { ...node, data: { ...node.data, ...values } } : node))

    return (
        <>
            <FacebookPostDialog open={open} onOpenChange={setOpen} onSubmit={submit} defaultValues={props.data} availableVariables={variables} />
            <BaseExecutionNode
                {...props}
                name="Post to Facebook"
                description={props.data.pageName || "Not configured"}
                Icon="/logos/facebook.svg"
                onSettings={() => setOpen(true)}
                onDoubleClick={() => setOpen(true)}
            />
        </>
    )
})
FacebookPostNode.displayName = "FacebookPostNode"
