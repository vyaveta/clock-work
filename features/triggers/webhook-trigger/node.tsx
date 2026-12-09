"use client"

import { memo, useState } from "react"
import type { NodeProps } from "@xyflow/react"
import { WebhookIcon } from "lucide-react"
import { useNodeStatus } from "@/features/executions/hooks/use-node-status"
import { BaseTriggerNode } from "@/features/triggers/base-trigger-node"
import { webhookTriggerChannel } from "@/inngest/channels/webhook-trigger"
import { getWebhookRealtimeToken } from "./actions"
import { WebhookTriggerDialog } from "./dialog"

export const WebhookTriggerNode = memo((props: NodeProps) => {
    const [open, setOpen] = useState(false)

    const channel = webhookTriggerChannel({ name: props.id })
    const { status: nodeStatus } = useNodeStatus({
        nodeId: props.id,
        refreshToken: () => getWebhookRealtimeToken(props.id),
        channel,
    })

    return (
        <>
            <WebhookTriggerDialog open={open} onOpenChange={setOpen} nodeId={props.id} />
            <BaseTriggerNode
                {...props}
                Icon={WebhookIcon}
                name="Webhook"
                description="When its URL is called"
                status={nodeStatus}
                onSettings={() => setOpen(true)}
                onDoubleClick={() => setOpen(true)}
            />
        </>
    )
})

WebhookTriggerNode.displayName = "WebhookTriggerNode"
