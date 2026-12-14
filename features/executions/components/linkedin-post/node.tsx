"use client"

import { memo, useMemo, useState } from "react"
import { useReactFlow, type Node, type NodeProps } from "@xyflow/react"
import { BaseExecutionNode } from "@/features/executions/components/base-execution-node"
import { getUpstreamVariables } from "@/lib/workflow-variables"
import { LinkedInPostDialog } from "./dialog"
import { LINKEDIN_POST_TYPES, type LinkedInPostData } from "./types"

export const LinkedInPostNode = memo((props: NodeProps<Node<Partial<LinkedInPostData>>>) => {
    const { setNodes, getNodes, getEdges } = useReactFlow()
    const [open, setOpen] = useState(false)
    const variables = useMemo(() => getUpstreamVariables(props.id, getNodes(), getEdges()), [open, props.id]) // eslint-disable-line react-hooks/exhaustive-deps
    const submit = (values: LinkedInPostData) =>
        setNodes((nodes) => nodes.map((node) => node.id === props.id ? { ...node, data: { ...node.data, ...values } } : node))
    const { accountName, postType } = props.data

    return (
        <>
            <LinkedInPostDialog open={open} onOpenChange={setOpen} onSubmit={submit} defaultValues={props.data} availableVariables={variables} />
            <BaseExecutionNode
                {...props}
                name="Post to LinkedIn"
                description={accountName ? `${LINKEDIN_POST_TYPES[postType ?? "text"]} · ${accountName}` : "Not configured"}
                Icon="/logos/linkedin.svg"
                onSettings={() => setOpen(true)}
                onDoubleClick={() => setOpen(true)}
            />
        </>
    )
})
LinkedInPostNode.displayName = "LinkedInPostNode"
