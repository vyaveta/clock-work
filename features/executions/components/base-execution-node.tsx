"use client"

import { Position, useReactFlow, type NodeProps } from "@xyflow/react"
import { type LucideIcon } from "lucide-react"
import Image from "next/image"
import { memo, useEffect, useRef, type ReactNode } from "react"
import WorkflowNode from "@/components/layout/workflow-node"
import { BaseHandle } from "@/components/react-flow/base-handle"
import { BaseNode, BaseNodeContent } from "@/components/react-flow/base-node"
import { useCanvasPreview } from "@/components/react-flow/canvas-preview"
import { NodeStatus, NodeStatusIndicator } from "@/components/react-flow/node-status-indicator"
import { useNodeStatus, type SupportedChannel } from "../hooks/use-node-status"
import { getNodeRealtimeToken } from "./http-request/actions"
import { ERROR_OUTPUT } from "@/lib/workflow-variables"
import { cn } from "@/lib/utils"

/** A named output, e.g. the True and False branches of an If/Else. */
export type NodeOutput = {
    /** Saved as the connection's `fromOutput`; the run follows it when the node picks it. */
    id: string
    label: string
    /** Handle colours. */
    className?: string
    labelClassName?: string
}

interface BaseExecutionNodeProps extends NodeProps {
    name: string
    Icon: string | LucideIcon
    children?: ReactNode
    description?: string
    status?: NodeStatus
    onSettings?: () => void
    onDoubleClick?: () => void
    onExecutionError?: (message: string) => void
    refreshStatusToken?: () => Promise<any>
    statusChannel?: SupportedChannel
    /** Several named outputs on the right in place of the usual single one (If/Else: True and False). */
    outputs?: NodeOutput[]
    /** The red "on error" output at the bottom. Off for nodes that can only fail on bad settings. */
    errorOutput?: boolean
    /** How much of its work a running step has finished, 0 to 1 (For each). Shown as a thin bar while the step runs. */
    progress?: number
}

export const BaseExecutionNode = memo(
    ({ id, data, Icon, name, description, children, status = "initial", targetPosition, sourcePosition, onSettings, onDoubleClick, onExecutionError, refreshStatusToken, statusChannel, outputs, errorOutput = true, progress }: BaseExecutionNodeProps) => {


        const { setNodes, setEdges } = useReactFlow()
        const preview = useCanvasPreview()

        const handleRemove = () => {
            setNodes((nodes) => nodes.filter((node) => node.id !== id))
            setEdges((edges) => edges.filter((edge) => edge.source !== id && edge.target !== id))
        }

        const { status: nodeStatus, error } = useNodeStatus({
            nodeId: id,
            refreshToken: refreshStatusToken ?? (() => getNodeRealtimeToken(id)),
            channel: statusChannel,
        });

        const lastNotifiedError = useRef<string | null>(null)
        useEffect(() => {
            if (nodeStatus !== "error") {
                lastNotifiedError.current = null
                return
            }
            if (error && error !== lastNotifiedError.current) {
                lastNotifiedError.current = error
                onExecutionError?.(error)
            }
        }, [error, nodeStatus, onExecutionError])

        return (
            <WorkflowNode
                name={name}
                description={description}
                problem={nodeStatus === "error" ? error ?? undefined : undefined}
                // The bar goes away the moment the step reports that it ended, even if the history hasn't caught up yet.
                progress={nodeStatus === "success" || nodeStatus === "error" ? undefined : progress}
                onSettings={onSettings}
                onRemove={handleRemove}
            >
                <NodeStatusIndicator
                    status={nodeStatus}
                    variant="border"
                >
                    <BaseNode
                        onDoubleClick={preview ? undefined : onDoubleClick}
                        status={nodeStatus}
                    >
                        {/* A node with several outputs is taller, so its handles have room. */}
                        <BaseNodeContent className={cn(outputs && outputs.length > 1 && "py-5")}>
                            {typeof Icon === "string" ? (
                                <Image src={Icon} alt={name} width={16} height={16} className="size-4 object-contain" />
                            ) :
                                <Icon className="size-4 text-muted-foreground" />
                            }
                            {children}
                            <BaseHandle
                                id={"target-1"}
                                type="target"
                                position={Position.Left}
                            />
                            {outputs ? outputs.map((output, index) => {
                                // Spread evenly down the right side; the first label sits above its handle, the others below,
                                // so the labels never cover the lines leaving the handles.
                                const top = `${((index + 1) / (outputs.length + 1)) * 100}%`
                                return (
                                    <BaseHandle
                                        key={output.id}
                                        id={output.id}
                                        type="source"
                                        position={Position.Right}
                                        title={`${output.label}: connect the steps to run when this is the result`}
                                        style={{ top }}
                                        className={output.className}
                                    >
                                        <span
                                            aria-hidden
                                            className={cn(
                                                "pointer-events-none absolute left-3.5 text-[9px] leading-none font-semibold whitespace-nowrap select-none",
                                                index === 0 ? "bottom-2" : "top-2",
                                                output.labelClassName,
                                            )}
                                        >
                                            {output.label}
                                        </span>
                                    </BaseHandle>
                                )
                            }) : (
                                <BaseHandle
                                    id={"source-1"}
                                    type="source"
                                    position={Position.Right}
                                />
                            )}
                            {errorOutput && (
                                <BaseHandle
                                    id={ERROR_OUTPUT}
                                    type="source"
                                    position={Position.Bottom}
                                    title="On error: connect a fallback node that runs only if this node fails"
                                    className="!border-red-400 !bg-red-500"
                                />
                            )}
                        </BaseNodeContent>
                    </BaseNode>
                </NodeStatusIndicator>
            </WorkflowNode>
        )
    }
)

BaseExecutionNode.displayName = "BaseExecutionNode"
