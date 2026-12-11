"use client"

import { memo, useMemo, useState } from "react"
import { useReactFlow, type Node, type NodeProps } from "@xyflow/react"
import { CloudIcon, CpuIcon, RouteIcon, type LucideIcon } from "lucide-react"
import { BaseExecutionNode } from "@/features/executions/components/base-execution-node"
import { getUpstreamVariables } from "@/lib/workflow-variables"
import { AiPromptDialog, type AiPromptFormType } from "./dialog"
import { ANTHROPIC, CLOUDFLARE, NVIDIA, OPENAI, OPENROUTER, type AiProvider } from "./providers"

const aiPromptNode = (provider: AiProvider, Icon: string | LucideIcon) => {
    const AiPromptNode = memo((props: NodeProps<Node<Partial<AiPromptFormType>>>) => {
        const { setNodes, getNodes, getEdges } = useReactFlow()
        const [open, setOpen] = useState(false)
        const variables = useMemo(() => getUpstreamVariables(props.id, getNodes(), getEdges()), [open, props.id]) // eslint-disable-line react-hooks/exhaustive-deps

        const prompt = props.data?.userPrompt?.replace(/\s+/g, " ").trim()
        const description = prompt ? (prompt.length > 48 ? `${prompt.slice(0, 48)}…` : prompt) : "Double-click to set up"

        return (
            <>
                <AiPromptDialog
                    provider={provider}
                    icon={Icon}
                    open={open}
                    onOpenChange={setOpen}
                    defaultValues={props.data}
                    availableVariables={variables}
                    onSubmit={(values) => setNodes((nodes) => nodes.map((node) => node.id === props.id ? { ...node, data: { ...node.data, ...values } } : node))}
                />
                <BaseExecutionNode
                    {...props}
                    name={provider.label}
                    description={description}
                    Icon={Icon}
                    onSettings={() => setOpen(true)}
                    onDoubleClick={() => setOpen(true)}
                />
            </>
        )
    })
    AiPromptNode.displayName = `${provider.label}Node`
    return AiPromptNode
}

export const OpenRouterNode = aiPromptNode(OPENROUTER, RouteIcon)
export const CloudflareNode = aiPromptNode(CLOUDFLARE, CloudIcon)
export const NvidiaNode = aiPromptNode(NVIDIA, CpuIcon)
export const OpenAiNode = aiPromptNode(OPENAI, "/logos/openai.svg")
export const AnthropicNode = aiPromptNode(ANTHROPIC, "/logos/anthropic.svg")
