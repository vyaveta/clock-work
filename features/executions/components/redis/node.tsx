"use client"

import { memo, useMemo, useState } from "react"
import { useReactFlow, type Node, type NodeProps } from "@xyflow/react"
import { BaseExecutionNode } from "@/features/executions/components/base-execution-node"
import { getUpstreamVariables } from "@/lib/workflow-variables"
import { describeRedis, toRedisData, type RedisData } from "./config"
import { RedisDialog } from "./dialog"

export const RedisNode = memo((props: NodeProps<Node<Partial<RedisData>>>) => {
    const { setNodes, getNodes, getEdges } = useReactFlow()
    const [open, setOpen] = useState(false)
    const variables = useMemo(() => getUpstreamVariables(props.id, getNodes(), getEdges()), [open, props.id]) // eslint-disable-line react-hooks/exhaustive-deps
    const config = toRedisData(props.data)

    return (
        <>
            <RedisDialog
                open={open}
                onOpenChange={setOpen}
                value={config}
                variables={variables}
                onSave={(next) => setNodes((nodes) => nodes.map((node) => node.id === props.id ? { ...node, data: { ...node.data, ...next } } : node))}
            />
            <BaseExecutionNode
                {...props}
                name="Redis"
                description={describeRedis(config)}
                Icon="/logos/redis.svg"
                onSettings={() => setOpen(true)}
                onDoubleClick={() => setOpen(true)}
            />
        </>
    )
})
RedisNode.displayName = "RedisNode"
