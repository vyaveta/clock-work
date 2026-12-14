"use client"

import { memo, useMemo, useState } from "react"
import { useReactFlow, type Node, type NodeProps } from "@xyflow/react"
import { UserCheckIcon } from "lucide-react"
import { BaseExecutionNode, type NodeOutput } from "@/features/executions/components/base-execution-node"
import { getUpstreamVariables } from "@/lib/workflow-variables"
import { APPROVED_OUTPUT, REJECTED_OUTPUT, approvalProblem, toApprovalData, type ApprovalData } from "./config"
import { ApprovalDialog } from "./dialog"

// Approved on top, Rejected below; the canvas draws their lines in the same colours (features/editor/components/branch-edge.tsx).
const OUTCOMES: NodeOutput[] = [
    { id: APPROVED_OUTPUT, label: "Approved", className: "!border-emerald-400 !bg-emerald-500", labelClassName: "text-emerald-700 dark:text-emerald-400" },
    { id: REJECTED_OUTPUT, label: "Rejected", className: "!border-slate-400 !bg-slate-500", labelClassName: "text-muted-foreground" },
]

export const ApprovalNode = memo((props: NodeProps<Node<Partial<ApprovalData>>>) => {
    const { setNodes, getNodes, getEdges } = useReactFlow()
    const [open, setOpen] = useState(false)
    const variables = useMemo(() => getUpstreamVariables(props.id, getNodes(), getEdges()), [open, props.id]) // eslint-disable-line react-hooks/exhaustive-deps
    const config = toApprovalData(props.data)

    return (
        <>
            <ApprovalDialog
                open={open}
                onOpenChange={setOpen}
                value={config}
                variables={variables}
                onSave={(next) => setNodes((nodes) => nodes.map((node) => node.id === props.id ? { ...node, data: { ...node.data, ...next } } : node))}
            />
            <BaseExecutionNode
                {...props}
                name="Approval"
                description={approvalProblem(config) ? "Double-click to set up" : config.title}
                Icon={UserCheckIcon}
                outputs={OUTCOMES}
                onSettings={() => setOpen(true)}
                onDoubleClick={() => setOpen(true)}
            />
        </>
    )
})
ApprovalNode.displayName = "ApprovalNode"
