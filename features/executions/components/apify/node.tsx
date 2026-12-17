"use client"

import { memo, useMemo, useState } from "react"
import { useReactFlow, type Node, type NodeProps } from "@xyflow/react"
import { ScanSearchIcon } from "lucide-react"
import { BaseExecutionNode } from "@/features/executions/components/base-execution-node"
import { getUpstreamVariables } from "@/lib/workflow-variables"
import { ApifyDialog } from "./dialog"
import { describeApify, toApifyData, type ApifyData } from "./config"

export const ApifyNode = memo((props: NodeProps<Node<Partial<ApifyData>>>) => {
    const { setNodes, getNodes, getEdges } = useReactFlow()
    const [open, setOpen] = useState(false)
    const variables = useMemo(() => getUpstreamVariables(props.id, getNodes(), getEdges()), [open, props.id]) // eslint-disable-line react-hooks/exhaustive-deps
    const config = toApifyData(props.data)

    return (
        <>
            <ApifyDialog
                open={open}
                onOpenChange={setOpen}
                value={config}
                variables={variables}
                onSave={(next) => setNodes((nodes) => nodes.map((node) => node.id === props.id ? { ...node, data: { ...node.data, ...next } } : node))}
            />
            <BaseExecutionNode
                {...props}
                name="Apify"
                description={describeApify(config)}
                Icon={ScanSearchIcon}
                onSettings={() => setOpen(true)}
                onDoubleClick={() => setOpen(true)}
            />
        </>
    )
})
ApifyNode.displayName = "ApifyNode"
