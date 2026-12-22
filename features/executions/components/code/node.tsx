"use client"

import { memo, useMemo, useState } from "react"
import { useReactFlow, type Node, type NodeProps } from "@xyflow/react"
import { SquareCodeIcon } from "lucide-react"
import { BaseExecutionNode } from "@/features/executions/components/base-execution-node"
import { parseName } from "@/features/executions/components/modify/config"
import { getUpstreamVariables, type VariableInfo } from "@/lib/workflow-variables"
import { DEFAULT_CODE_VARIABLE, codeProblem, neverReturns, toCodeData, type CodeData } from "./config"
import { CodeDialog } from "./dialog"

/** A result name no earlier step uses, so that a second Code step doesn't overwrite the first. */
const freeName = (variables: VariableInfo[]) => {
    const taken = new Set(variables.map((variable) => parseName(variable.path)?.[0]))
    let name = DEFAULT_CODE_VARIABLE
    for (let number = 2; taken.has(name); number++) name = `${DEFAULT_CODE_VARIABLE}${number}`
    return name
}

export const CodeNode = memo((props: NodeProps<Node<Partial<CodeData>>>) => {
    const { setNodes, getNodes, getEdges } = useReactFlow()
    const [open, setOpen] = useState(false)
    const variables = useMemo(() => getUpstreamVariables(props.id, getNodes(), getEdges()), [open, props.id]) // eslint-disable-line react-hooks/exhaustive-deps
    const saved = toCodeData(props.data)
    // Only a node that has never been set up is offered another name; a saved one keeps what the runner will use.
    const config = props.data.code === undefined && !props.data.variableName ? { ...saved, variableName: freeName(variables) } : saved

    return (
        <>
            <CodeDialog
                open={open}
                onOpenChange={setOpen}
                value={config}
                variables={variables}
                onSave={(next) => setNodes((nodes) => nodes.map((node) => node.id === props.id ? { ...node, data: { ...node.data, ...next } } : node))}
            />
            {/* One output, and the red "On error" one: code can fail on the data it is given. */}
            <BaseExecutionNode
                {...props}
                name="Code"
                description={config.hidden && !config.code ? "Code kept private by its author"
                    : codeProblem(config) ? "Double-click to write code"
                        : neverReturns(config.code) ? "No return: this will fail"
                            : `Returns {{${config.variableName}}}`}
                Icon={SquareCodeIcon}
                onSettings={() => setOpen(true)}
                onDoubleClick={() => setOpen(true)}
            />
        </>
    )
})
CodeNode.displayName = "CodeNode"
