"use client"

import { memo, useState } from "react"
import { useReactFlow, type Node, type NodeProps } from "@xyflow/react"
import { useNodeStatus } from "@/features/executions/hooks/use-node-status"
import { BaseTriggerNode } from "@/features/triggers/base-trigger-node"
import { describeGithubTrigger, toGithubTriggerData, type GithubTriggerData } from "@/features/github/config"
import { githubTriggerChannel } from "@/inngest/channels/github-trigger"
import { getGithubRealtimeToken } from "./actions"
import { GithubTriggerDialog } from "./dialog"

export const GithubTriggerNode = memo((props: NodeProps<Node<Partial<GithubTriggerData>>>) => {
    const { setNodes } = useReactFlow()
    const [open, setOpen] = useState(false)
    const config = toGithubTriggerData(props.data)

    const channel = githubTriggerChannel({ name: props.id })
    const { status: nodeStatus } = useNodeStatus({
        nodeId: props.id,
        refreshToken: () => getGithubRealtimeToken(props.id),
        channel,
    })

    return (
        <>
            <GithubTriggerDialog
                open={open}
                onOpenChange={setOpen}
                nodeId={props.id}
                value={config}
                onSave={(next) => setNodes((nodes) => nodes.map((node) => node.id === props.id ? { ...node, data: { ...node.data, ...next } } : node))}
            />
            <BaseTriggerNode
                {...props}
                Icon="/logos/github.svg"
                name="GitHub"
                description={describeGithubTrigger(config)}
                status={nodeStatus}
                onSettings={() => setOpen(true)}
                onDoubleClick={() => setOpen(true)}
            />
        </>
    )
})

GithubTriggerNode.displayName = "GithubTriggerNode"
