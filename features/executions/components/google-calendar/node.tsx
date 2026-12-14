"use client"

import { memo, useMemo, useState } from "react"
import { useReactFlow, type Node, type NodeProps } from "@xyflow/react"
import { BaseExecutionNode } from "@/features/executions/components/base-execution-node"
import { getUpstreamVariables } from "@/lib/workflow-variables"
import { describeGoogleCalendar, toGoogleCalendarData, type GoogleCalendarData } from "./config"
import { GoogleCalendarDialog } from "./dialog"

export const GoogleCalendarNode = memo((props: NodeProps<Node<Partial<GoogleCalendarData>>>) => {
    const { setNodes, getNodes, getEdges } = useReactFlow()
    const [open, setOpen] = useState(false)
    const variables = useMemo(() => getUpstreamVariables(props.id, getNodes(), getEdges()), [open, props.id]) // eslint-disable-line react-hooks/exhaustive-deps
    const config = toGoogleCalendarData(props.data)

    return (
        <>
            <GoogleCalendarDialog
                open={open}
                onOpenChange={setOpen}
                value={config}
                variables={variables}
                onSave={(next) => setNodes((nodes) => nodes.map((node) => node.id === props.id ? { ...node, data: { ...node.data, ...next } } : node))}
            />
            <BaseExecutionNode
                {...props}
                name="Google Calendar"
                description={props.data.operation ? describeGoogleCalendar(config) || "Double-click to set up" : "Double-click to set up"}
                Icon="/logos/googlecalendar.svg"
                onSettings={() => setOpen(true)}
                onDoubleClick={() => setOpen(true)}
            />
        </>
    )
})
GoogleCalendarNode.displayName = "GoogleCalendarNode"
