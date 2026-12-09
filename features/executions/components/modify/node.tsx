"use client"

import { memo, useMemo, useState } from "react"
import { useReactFlow, type Node, type NodeProps } from "@xyflow/react"
import { VariableIcon } from "lucide-react"
import { BaseExecutionNode } from "@/features/executions/components/base-execution-node"
import { getUpstreamVariables } from "@/lib/workflow-variables"
import { describeModify, toModifyData, type ModifyData } from "./config"
import { ModifyDialog } from "./dialog"

export const ModifyNode = memo((props: NodeProps<Node<Partial<ModifyData>>>) => {
    const { setNodes, getNodes, getEdges } = useReactFlow()
    const [open, setOpen] = useState(false)
    const variables = useMemo(() => getUpstreamVariables(props.id, getNodes(), getEdges()), [open, props.id]) // eslint-disable-line react-hooks/exhaustive-deps
    const config = toModifyData(props.data)

    return (
        <>
            <ModifyDialog
                open={open}
                onOpenChange={setOpen}
                value={config}
                variables={variables}
                onSave={(next) => setNodes((nodes) => nodes.map((node) => node.id === props.id ? { ...node, data: { ...node.data, ...next } } : node))}
            />
            {/* One output, and the red "On error" one: a change can fail on the data it is given. */}
            <BaseExecutionNode
                {...props}
                name="Modify"
                description={describeModify(config)}
                Icon={VariableIcon}
                onSettings={() => setOpen(true)}
                onDoubleClick={() => setOpen(true)}
            />
        </>
    )
})
ModifyNode.displayName = "ModifyNode"
