"use client"

import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbSeparator } from "@/components/ui/breadcrumb"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Separator } from "@/components/ui/separator"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { ThemeToggle } from "@/components/layout/theme-toggle"
import { useSuspenseWorkflow, useUpdateWorkflow, useUpdateWorkflowName } from "@/features/workflows/hooks/use-workflows"
import { cn } from "@/lib/utils"
import { editorAtom, editorDirtyAtom } from "@/store/atoms"
import { useAtomValue } from "jotai"
import { GlobeIcon, SaveIcon, Share2Icon } from "lucide-react"
import Link from "next/link"
import React, { useEffect, useRef, useState } from "react"
import { ShareWorkflowDialog } from "@/features/explore/components/share-workflow-dialog"
import { PikaButton } from "@/features/pika/components/pika-button"
import { RunHistoryButton, RunHistoryPanel } from "./run-history"

export const EditorSaveButton = ({ workflowId }: { workflowId: string }) => {

    const editor = useAtomValue(editorAtom)
    const dirty = useAtomValue(editorDirtyAtom)
    const saveWorkflow = useUpdateWorkflow()

    const handleSave = () => {
        if (!editor) {
            return
        }
        saveWorkflow.mutate({
            id: workflowId,
            nodes: editor.getNodes(),
            edges: editor.getEdges()
        })
    }

    return (
        <div className="ml-auto flex items-center gap-2.5" >
            {dirty && (
                <span className="hidden items-center gap-1.5 text-xs text-muted-foreground sm:inline-flex">
                    <span className="size-1.5 rounded-full bg-amber-500" />Unsaved changes
                </span>
            )}
            <Button size={"sm"} onClick={handleSave} disabled={saveWorkflow.isPending} aria-label={dirty ? "Save (unsaved changes)" : undefined}>
                <SaveIcon className="size-4" />
                Save
            </Button>
        </div>
    )
}
/** Opens the share settings; shows "Public" while the workflow is listed in Explore. */
export const EditorShareButton = ({ workflowId }: { workflowId: string }) => {
    const { data: workflow } = useSuspenseWorkflow(workflowId)
    const [open, setOpen] = useState(false)
    return (
        <>
            <Button
                variant="ghost"
                size="sm"
                aria-haspopup="dialog"
                onClick={() => setOpen(true)}
                title={workflow.isPublic ? "Public: listed in Explore. Change who can see it." : "Share it in Explore"}
            >
                {workflow.isPublic ? <GlobeIcon className="size-4 text-primary" /> : <Share2Icon className="size-4" />}
                <span className="sr-only sm:not-sr-only">{workflow.isPublic ? "Public" : "Share"}</span>
            </Button>
            <ShareWorkflowDialog workflow={workflow} open={open} onOpenChange={setOpen} />
        </>
    )
}

export const EditorBreadcrumbs = ({ workflowId }: { workflowId: string }) => {
    return (
        <Breadcrumb className="min-w-0">
            <BreadcrumbList className="flex-nowrap">
                <BreadcrumbItem className="hidden shrink-0 sm:inline-flex md:hidden lg:inline-flex">
                    <BreadcrumbLink asChild>
                        <Link prefetch href={"/workflows"} >
                            Workflows
                        </Link>
                    </BreadcrumbLink>
                </BreadcrumbItem>
                <BreadcrumbSeparator className="hidden sm:block md:hidden lg:block" />
                <EditorNameInput workflowId={workflowId} />
            </BreadcrumbList>
        </Breadcrumb>
    )
}

export const EditorNameInput = ({ workflowId }: { workflowId: string }) => {

    const { data: workflow } = useSuspenseWorkflow(workflowId)
    const updateWorkflow = useUpdateWorkflowName()

    const [isEditing, setIsEditing] = useState(false)
    const [name, setName] = useState(workflow.name)

    const inputRef = useRef<HTMLInputElement>(null)

    useEffect(() => {
        if (workflow.name) {
            setName(workflow.name)
        }
    }, [workflow.name])

    useEffect(() => {
        if (isEditing && inputRef.current) {
            inputRef.current.focus()
            inputRef.current.select()
        }
    }, [isEditing])

    const handleSave = async () => {
        if (name === workflow.name) {
            setIsEditing(false)
            return
        }
        setIsEditing(false)
        try {
            await updateWorkflow.mutateAsync({
                id: workflowId,
                name
            })

        } catch (error) {
            setName(workflow.name)

        }
    }

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key == "Enter") {
            handleSave()
        }
        if (e.key == "Escape") {
            setName(workflow.name)
            setIsEditing(false)
        }
    }

    if (isEditing) {
        return (
            <Input ref={inputRef} value={name} onChange={(e) => setName(e.target.value)} onBlur={handleSave} onKeyDown={handleKeyDown}
                aria-label="Workflow name"
                data-pika="ask"
                className={cn(
                    "h-7 w-auto min-w-25 px-2",
                )}
                disabled={updateWorkflow.isPending}
            />
        )
    }

    return (
        <BreadcrumbItem className={cn(
            "block min-w-0 truncate cursor-pointer hover:text-foreground transition-colors",
            updateWorkflow.isPending && "cursor-wait opacity-50 animate-pulse"
        )}
            title={workflow.name}
            onClick={() => setIsEditing(true)} >
            {workflow.name}
        </BreadcrumbItem>
    )
}


export const EditorHeader = ({ workflowId }: { workflowId: string }) => {

    const { data: workflow } = useSuspenseWorkflow(workflowId)

    return (
        <header className='flex h-14 shrink-0 items-center gap-2 border-b px-4 bg-background' >
            <SidebarTrigger className="-ml-1" />
            <Separator orientation="vertical" className="mr-1 data-[orientation=vertical]:h-4" />
            <div className="flex min-w-0 flex-row items-center justify-between gap-x-2 w-full sm:gap-x-4" >
                <EditorBreadcrumbs workflowId={workflowId} />
                <div className="flex shrink-0 items-center gap-x-0.5 sm:gap-x-2 lg:gap-x-4">
                    <PikaButton />
                    {/* On a phone, and on a tablet beside the sidebar, there is no room for it here; it is also in the header of every other page. */}
                    <div className="hidden sm:block md:hidden lg:block"><ThemeToggle /></div>
                    <EditorShareButton workflowId={workflowId} />
                    <RunHistoryButton workflowId={workflowId} />
                    <EditorSaveButton workflowId={workflowId} />
                </div>

            </div>
            <RunHistoryPanel workflowId={workflowId} workflowName={workflow.name} />
        </header>
    )
}