"use client"

import { memo, useMemo, useState } from "react"
import { useReactFlow, type Node, type NodeProps } from "@xyflow/react"
import { BaseExecutionNode } from "@/features/executions/components/base-execution-node"
import { getUpstreamVariables } from "@/lib/workflow-variables"
import { describeSlack, toSlackData, type SlackMessageData } from "./config"
import { SlackMessageDialog } from "./dialog"

export const SlackMessageNode = memo((props: NodeProps<Node<Partial<SlackMessageData>>>) => {
    const { setNodes, getNodes, getEdges } = useReactFlow()
    const [open, setOpen] = useState(false)
    const variables = useMemo(() => getUpstreamVariables(props.id, getNodes(), getEdges()), [open, props.id]) // eslint-disable-line react-hooks/exhaustive-deps
    const config = toSlackData(props.data)

    return (
        <>
            <SlackMessageDialog
                open={open}
                onOpenChange={setOpen}
                value={config}
                variables={variables}
                onSave={(next) => setNodes((nodes) => nodes.map((node) => node.id === props.id ? { ...node, data: { ...node.data, ...next } } : node))}
            />
            <BaseExecutionNode
                {...props}
                name="Send to Slack"
                description={describeSlack(config)}
                Icon="/logos/slack.svg"
                onSettings={() => setOpen(true)}
                onDoubleClick={() => setOpen(true)}
            />
        </>
    )
})
SlackMessageNode.displayName = "SlackMessageNode"
