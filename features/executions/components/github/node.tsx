"use client"

import { memo, useMemo, useState } from "react"
import { useReactFlow, type Node, type NodeProps } from "@xyflow/react"
import { BaseExecutionNode } from "@/features/executions/components/base-execution-node"
import { describeGithub, toGithubData, type GithubData } from "@/features/github/config"
import { getUpstreamVariables } from "@/lib/workflow-variables"
import { GithubDialog } from "./dialog"

export const GithubNode = memo((props: NodeProps<Node<Partial<GithubData>>>) => {
    const { setNodes, getNodes, getEdges } = useReactFlow()
    const [open, setOpen] = useState(false)
    const variables = useMemo(() => getUpstreamVariables(props.id, getNodes(), getEdges()), [open, props.id]) // eslint-disable-line react-hooks/exhaustive-deps
    const config = toGithubData(props.data)

    return (
        <>
            <GithubDialog
                open={open}
                onOpenChange={setOpen}
                value={config}
                variables={variables}
                onSave={(next) => setNodes((nodes) => nodes.map((node) => node.id === props.id ? { ...node, data: { ...node.data, ...next } } : node))}
            />
            <BaseExecutionNode
                {...props}
                name="GitHub"
                description={props.data.credentialId ? describeGithub(config) : "Double-click to set up"}
                Icon="/logos/github.svg"
                onSettings={() => setOpen(true)}
                onDoubleClick={() => setOpen(true)}
            />
        </>
    )
})
GithubNode.displayName = "GithubNode"
