"use client"

import { memo, useState } from "react"
import { useReactFlow, type NodeProps } from "@xyflow/react"
import { InboxIcon } from "lucide-react"
import { BaseTriggerNode } from "@/features/triggers/base-trigger-node"
import { useNodeStatus } from "@/features/executions/hooks/use-node-status"
import { getNodeRealtimeToken } from "@/features/executions/components/http-request/actions"
import { GMAIL_INTERVALS, describeGmailTrigger, toGmailTriggerData } from "./config"
import { GmailTriggerDialog } from "./dialog"

export const GmailTriggerNode = memo((props: NodeProps) => {
    const [open, setOpen] = useState(false)
    const { setNodes } = useReactFlow()
    const config = toGmailTriggerData(props.data)
    // The executor reports on the default node channel (see withNodeStatus).
    const { status } = useNodeStatus({ nodeId: props.id, refreshToken: () => getNodeRealtimeToken(props.id) })
    const every = GMAIL_INTERVALS.find((interval) => interval.value === config.interval)?.label

    return (
        <>
            <GmailTriggerDialog
                open={open}
                onOpenChange={setOpen}
                nodeId={props.id}
                value={config}
                onSave={(next) => setNodes((nodes) => nodes.map((node) => node.id === props.id ? { ...node, data: { ...node.data, ...next } } : node))}
            />
            <BaseTriggerNode
                {...props}
                Icon={InboxIcon}
                name="Gmail Trigger"
                description={typeof props.data?.interval === "number" ? `${describeGmailTrigger(config)} · every ${every}` : "Double-click to set up"}
                status={status}
                onSettings={() => setOpen(true)}
                onDoubleClick={() => setOpen(true)}
            />
        </>
    )
})

GmailTriggerNode.displayName = "GmailTriggerNode"
