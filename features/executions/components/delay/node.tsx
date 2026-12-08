"use client"

import { memo, useState } from "react"
import { useReactFlow, type Node, type NodeProps } from "@xyflow/react"
import { HourglassIcon } from "lucide-react"
import { BaseExecutionNode } from "@/features/executions/components/base-execution-node"
import { delayProblem, describeDelay, toDelayData, type DelayData } from "./config"
import { DelayDialog } from "./dialog"

export const DelayNode = memo((props: NodeProps<Node<Partial<DelayData>>>) => {
    const { setNodes } = useReactFlow()
    const [open, setOpen] = useState(false)
    const config = toDelayData(props.data)

    return (
        <>
            <DelayDialog
                open={open}
                onOpenChange={setOpen}
                value={config}
                onSave={(next) => setNodes((nodes) => nodes.map((node) => node.id === props.id ? { ...node, data: { ...node.data, ...next } } : node))}
            />
            <BaseExecutionNode
                {...props}
                name="Delay"
                description={delayProblem(config) ? "Check the wait time" : `Waits ${describeDelay(config)}`}
                Icon={HourglassIcon}
                // Waiting can't fail at run time, so there is no error path to connect.
                errorOutput={false}
                onSettings={() => setOpen(true)}
                onDoubleClick={() => setOpen(true)}
            />
        </>
    )
})
DelayNode.displayName = "DelayNode"
