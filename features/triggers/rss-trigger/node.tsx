"use client"

import { memo, useState } from "react"
import { useReactFlow, type NodeProps } from "@xyflow/react"
import { BaseTriggerNode } from "@/features/triggers/base-trigger-node"
import { useNodeStatus } from "@/features/executions/hooks/use-node-status"
import { getNodeRealtimeToken } from "@/features/executions/components/http-request/actions"
import { RSS_INTERVALS, describeFeeds, toRssTriggerData } from "@/features/rss/config"
import { RssTriggerDialog } from "./dialog"

export const RssTriggerNode = memo((props: NodeProps) => {
    const [open, setOpen] = useState(false)
    const { setNodes } = useReactFlow()
    const config = toRssTriggerData(props.data)
    // The executor reports on the default node channel (see withNodeStatus).
    const { status } = useNodeStatus({ nodeId: props.id, refreshToken: () => getNodeRealtimeToken(props.id) })
    const feeds = describeFeeds(config.feedUrls)
    const every = RSS_INTERVALS.find((interval) => interval.value === config.interval)?.label

    return (
        <>
            <RssTriggerDialog
                open={open}
                onOpenChange={setOpen}
                nodeId={props.id}
                value={config}
                onSave={(next) => setNodes((nodes) => nodes.map((node) => node.id === props.id ? { ...node, data: { ...node.data, ...next } } : node))}
            />
            <BaseTriggerNode
                {...props}
                Icon="/logos/rss.svg"
                name="RSS Trigger"
                description={feeds ? `${feeds} · every ${every}` : "Double-click to set up"}
                status={status}
                onSettings={() => setOpen(true)}
                onDoubleClick={() => setOpen(true)}
            />
        </>
    )
})

RssTriggerNode.displayName = "RssTriggerNode"
