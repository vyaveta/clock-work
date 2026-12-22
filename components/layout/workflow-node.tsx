"use client"

import { NodeToolbar, Position } from "@xyflow/react"
import { SettingsIcon, TrashIcon } from "lucide-react"
import type { ReactNode } from "react"
import { Button } from "../ui/button"
import { useCanvasPreview } from "../react-flow/canvas-preview"

/** What an unset step says in the editor; a read-only canvas can't be double-clicked. */
const SET_UP_HINT = "Double-click to set up"

interface WorkflowNodeProps {
    children: ReactNode
    showToolbar?: boolean,
    onRemove?: () => void,
    onSettings?: () => void
    name?: string
    description?: string
    /** Why the step failed in the latest run. Shown in place of the description. */
    problem?: string
    /** How much of its work a running step has finished, 0 to 1: a thin bar under its name. Left out for steps that can't tell. */
    progress?: number
}

export default function WorkflowNode({ children, onRemove, onSettings, showToolbar = true, name, description: givenDescription, problem, progress }: WorkflowNodeProps) {
    const preview = useCanvasPreview()
    const description = preview && givenDescription === SET_UP_HINT ? "Not set up" : givenDescription
    return <>
        {showToolbar && !preview && (
            <NodeToolbar>
                <Button size={"sm"} variant={"ghost"} onClick={onSettings}>
                    <SettingsIcon className="size-4" />
                </Button>
                <Button size={"sm"} variant={"ghost"} onClick={onRemove}>
                    <TrashIcon className="size-4" />
                </Button>
            </NodeToolbar>
        )}
        {children}
        <NodeToolbar
            position={Position.Bottom}
            isVisible
            className="max-w-50 text-center"
        >
            {name && (
                <p className="text-sm font-medium">{name}</p>
            )}
            {problem ? (
                <p title={problem} className="line-clamp-4 text-xs break-words text-destructive">
                    {problem}
                </p>
            ) : description && (
                <p className="text-muted-foreground truncate text-sm">
                    {description}
                </p>
            )}
            {progress !== undefined && (
                <div
                    role="progressbar"
                    aria-label={`${name ?? "Step"} progress`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(progress * 100)}
                    className="mx-auto mt-1 h-1 w-28 overflow-hidden rounded-full bg-blue-600/15"
                >
                    <div className="h-full rounded-full bg-blue-600 transition-[width] duration-500 ease-out" style={{ width: `${Math.round(progress * 100)}%` }} />
                </div>
            )}
        </NodeToolbar>
    </>
}