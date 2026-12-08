"use client"

import { memo, useMemo, useState } from "react"
import { useReactFlow, type Node, type NodeProps } from "@xyflow/react"
import { SplitIcon } from "lucide-react"
import { BaseExecutionNode, type NodeOutput } from "@/features/executions/components/base-execution-node"
import { getUpstreamVariables } from "@/lib/workflow-variables"
import { FALSE_OUTPUT, TRUE_OUTPUT, describeIfElse, toIfElseData, type IfElseData } from "./config"
import { IfElseDialog } from "./dialog"

// True on top, False below; the canvas draws their lines in the same colours (features/editor/components/branch-edge.tsx).
const BRANCHES: NodeOutput[] = [
    { id: TRUE_OUTPUT, label: "True", className: "!border-emerald-400 !bg-emerald-500", labelClassName: "text-emerald-700 dark:text-emerald-400" },
    { id: FALSE_OUTPUT, label: "False", className: "!border-slate-400 !bg-slate-500", labelClassName: "text-muted-foreground" },
]

export const IfElseNode = memo((props: NodeProps<Node<Partial<IfElseData>>>) => {
    const { setNodes, getNodes, getEdges } = useReactFlow()
    const [open, setOpen] = useState(false)
    const variables = useMemo(() => getUpstreamVariables(props.id, getNodes(), getEdges()), [open, props.id]) // eslint-disable-line react-hooks/exhaustive-deps
    const config = toIfElseData(props.data)

    return (
        <>
            <IfElseDialog
                open={open}
                onOpenChange={setOpen}
                value={config}
                variables={variables}
                onSave={(next) => setNodes((nodes) => nodes.map((node) => node.id === props.id ? { ...node, data: { ...node.data, ...next } } : node))}
            />
            <BaseExecutionNode
                {...props}
                name="If/Else"
                description={describeIfElse(config)}
                Icon={SplitIcon}
                outputs={BRANCHES}
                // Bad settings fail the run; there is no separate error path.
                errorOutput={false}
                onSettings={() => setOpen(true)}
                onDoubleClick={() => setOpen(true)}
            />
        </>
    )
})
IfElseNode.displayName = "IfElseNode"
