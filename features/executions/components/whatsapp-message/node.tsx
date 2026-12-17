"use client"

import { memo, useMemo, useState } from "react"
import { useReactFlow, type Node, type NodeProps } from "@xyflow/react"
import { BaseExecutionNode } from "@/features/executions/components/base-execution-node"
import { getUpstreamVariables } from "@/lib/workflow-variables"
import { describeWhatsApp, toWhatsAppData, type WhatsAppMessageData } from "./config"
import { WhatsAppMessageDialog } from "./dialog"

export const WhatsAppMessageNode = memo((props: NodeProps<Node<Partial<WhatsAppMessageData>>>) => {
    const { setNodes, getNodes, getEdges } = useReactFlow()
    const [open, setOpen] = useState(false)
    const variables = useMemo(() => getUpstreamVariables(props.id, getNodes(), getEdges()), [open, props.id]) // eslint-disable-line react-hooks/exhaustive-deps
    const config = toWhatsAppData(props.data)

    return (
        <>
            <WhatsAppMessageDialog
                open={open}
                onOpenChange={setOpen}
                value={config}
                variables={variables}
                onSave={(next) => setNodes((nodes) => nodes.map((node) => node.id === props.id ? { ...node, data: { ...node.data, ...next } } : node))}
            />
            <BaseExecutionNode
                {...props}
                name="Send on WhatsApp"
                description={describeWhatsApp(config)}
                Icon="/logos/whatsapp.svg"
                onSettings={() => setOpen(true)}
                onDoubleClick={() => setOpen(true)}
            />
        </>
    )
})
WhatsAppMessageNode.displayName = "WhatsAppMessageNode"
