"use client"

import { memo, useMemo, useState } from "react"
import { useReactFlow, type Node, type NodeProps } from "@xyflow/react"
import { BaseExecutionNode } from "@/features/executions/components/base-execution-node"
import { getUpstreamVariables } from "@/lib/workflow-variables"
import { describeGoogleMeet, toGoogleMeetData, type GoogleMeetData } from "./config"
import { GoogleMeetDialog } from "./dialog"

export const GoogleMeetNode = memo((props: NodeProps<Node<Partial<GoogleMeetData>>>) => {
    const { setNodes, getNodes, getEdges } = useReactFlow()
    const [open, setOpen] = useState(false)
    const variables = useMemo(() => getUpstreamVariables(props.id, getNodes(), getEdges()), [open, props.id]) // eslint-disable-line react-hooks/exhaustive-deps
    const config = toGoogleMeetData(props.data)

    return (
        <>
            <GoogleMeetDialog
                open={open}
                onOpenChange={setOpen}
                value={config}
                variables={variables}
                onSave={(next) => setNodes((nodes) => nodes.map((node) => node.id === props.id ? { ...node, data: { ...node.data, ...next } } : node))}
            />
            <BaseExecutionNode
                {...props}
                name="Google Meet"
                description={describeGoogleMeet(config) || "Double-click to set up"}
                Icon="/logos/googlemeet.svg"
                onSettings={() => setOpen(true)}
                onDoubleClick={() => setOpen(true)}
            />
        </>
    )
})
GoogleMeetNode.displayName = "GoogleMeetNode"
