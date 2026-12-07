"use client"

import { NodeSelector } from "@/components/layout/node-selector"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { Kbd } from "@/components/ui/kbd"
import { PlusIcon } from "lucide-react"
import { memo, useEffect, useState } from "react"

const isTyping = (target: EventTarget | null) =>
    target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))

export const AddNodeButton = memo(() => {
    const [open, setOpen] = useState(false)

    // "N" opens the node picker from anywhere on the canvas.
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key.toLowerCase() !== "n" || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return
            if (isTyping(event.target) || document.querySelector("[role=dialog]")) return
            event.preventDefault()
            setOpen(true)
        }
        window.addEventListener("keydown", onKeyDown)
        return () => window.removeEventListener("keydown", onKeyDown)
    }, [])

    return (
        <Tooltip>
            <NodeSelector open={open} onOpenChange={setOpen}>
                <TooltipTrigger asChild>
                    <Button size="icon-lg" variant="outline" className="bg-background p-6 shadow-sm" aria-label="Add a node">
                        <PlusIcon className="size-6" />
                    </Button>
                </TooltipTrigger>
            </NodeSelector>
            <TooltipContent side="left" className="flex items-center gap-2">
                Add a node <Kbd>N</Kbd>
            </TooltipContent>
        </Tooltip>
    )
})

AddNodeButton.displayName = "AddNodeButton"
