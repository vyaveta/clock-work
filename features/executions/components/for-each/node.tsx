"use client"

import { memo, useMemo, useState } from "react"
import { useReactFlow, type Node, type NodeProps } from "@xyflow/react"
import { RepeatIcon } from "lucide-react"
import { BaseExecutionNode, type NodeOutput } from "@/features/executions/components/base-execution-node"
import { useLoopProgress } from "@/features/executions/hooks/use-loop-progress"
import { getUpstreamVariables } from "@/lib/workflow-variables"
import { DONE_OUTPUT, EACH_OUTPUT, describeForEach, describeLoopProgress, loopFraction, toForEachData, type ForEachData } from "./config"
import { ForEachDialog } from "./dialog"

// "Each item" on top, "Once complete" below; the canvas draws their lines in the same colours (features/editor/components/branch-edge.tsx).
const OUTPUTS: NodeOutput[] = [
    { id: EACH_OUTPUT, label: "Each item", className: "!border-violet-400 !bg-violet-500", labelClassName: "text-violet-700 dark:text-violet-400" },
    { id: DONE_OUTPUT, label: "Once complete", className: "!border-emerald-400 !bg-emerald-500", labelClassName: "text-emerald-700 dark:text-emerald-400" },
]

export const ForEachNode = memo((props: NodeProps<Node<Partial<ForEachData>>>) => {
    const { setNodes, getNodes, getEdges } = useReactFlow()
    const [open, setOpen] = useState(false)
    const variables = useMemo(() => getUpstreamVariables(props.id, getNodes(), getEdges()), [open, props.id]) // eslint-disable-line react-hooks/exhaustive-deps
    const config = toForEachData(props.data)
    // While it runs, the line under it says which item it is on, and a bar shows how far it has got.
    const running = useLoopProgress(props.id)

    return (
        <>
            <ForEachDialog
                open={open}
                onOpenChange={setOpen}
                value={config}
                variables={variables}
                onSave={(next) => setNodes((nodes) => nodes.map((node) => node.id === props.id ? { ...node, data: { ...node.data, ...next } } : node))}
            />
            <BaseExecutionNode
                {...props}
                name="For each item"
                description={running ? describeLoopProgress(running) : describeForEach(config)}
                progress={running ? loopFraction(running) : undefined}
                Icon={RepeatIcon}
                outputs={OUTPUTS}
                onSettings={() => setOpen(true)}
                onDoubleClick={() => setOpen(true)}
            />
        </>
    )
})
ForEachNode.displayName = "ForEachNode"
