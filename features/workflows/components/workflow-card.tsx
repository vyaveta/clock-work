"use client"

import { useRef, useState } from "react"
import Link from "next/link"
import { WhenOpen } from "@/features/sidebar/components/sidebar-context"
import { useRouter } from "next/navigation"
import {
    ArrowUpRightIcon, CalendarClockIcon, ChevronRightIcon, CopyIcon, GitForkIcon, GlobeIcon, HistoryIcon, InboxIcon, Loader2Icon, MoreHorizontalIcon, PencilIcon, PlusIcon,
    RssIcon, Share2Icon, StarIcon, Trash2Icon, TriangleAlertIcon, ZapIcon,
} from "lucide-react"
import { toast } from "sonner"
import {
    AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
    DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import { nodeLabel } from "@/features/executions/node-labels"
import { NodeIcon } from "@/features/executions/components/history/meta"
import { RelativeTime } from "@/features/executions/components/history/client-bits"
import { ShareWorkflowDialog } from "@/features/explore/components/share-workflow-dialog"
import { useDuplicateWorkflow, useRemoveWorkflow, useSuspenseWorkflows, useUpdateWorkflowName } from "../hooks/use-workflows"

export type WorkflowSummary = ReturnType<typeof useSuspenseWorkflows>["data"]["items"][number]

const MAX_STEPS = 4

const RUN_DOT: Record<string, { dot: string; label: string; text: string }> = {
    SUCCESS: { dot: "bg-primary", label: "Succeeded", text: "text-foreground" },
    FAILED: { dot: "bg-destructive", label: "Failed", text: "text-destructive" },
    RUNNING: { dot: "bg-amber-500 animate-pulse", label: "Running now", text: "text-amber-700 dark:text-amber-400" },
    CANCELLED: { dot: "bg-muted-foreground/50", label: "Cancelled", text: "text-muted-foreground" },
}

/** The workflow's steps as a row of icons: trigger first, then actions left to right. */
export function StepStrip({ steps }: { steps: string[] }) {
    if (!steps.length) {
        return (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <span className="flex size-8 items-center justify-center rounded-lg border border-dashed"><PlusIcon className="size-3.5" /></span>
                Empty, add a trigger to start
            </div>
        )
    }
    const shown = steps.slice(0, MAX_STEPS)
    const hidden = steps.length - shown.length
    return (
        <div className="flex items-center">
            {shown.map((type, index) => (
                <div key={`${type}-${index}`} className="flex items-center">
                    {index > 0 && <span className="h-px w-2.5 bg-border" />}
                    <Tooltip>
                        <TooltipTrigger asChild>
                            <span className="relative z-10 flex size-8 items-center justify-center rounded-lg border bg-background shadow-xs">
                                <NodeIcon type={type} className="size-4 text-muted-foreground" />
                            </span>
                        </TooltipTrigger>
                        <TooltipContent>{nodeLabel(type)}</TooltipContent>
                    </Tooltip>
                </div>
            ))}
            {hidden > 0 && (
                <>
                    <span className="h-px w-2.5 bg-border" />
                    <span className="flex h-8 min-w-8 items-center justify-center rounded-lg border bg-muted px-1.5 text-xs font-medium text-muted-foreground">+{hidden}</span>
                </>
            )}
        </div>
    )
}

function TriggerLine({ workflow }: { workflow: WorkflowSummary }) {
    const [first, ...more] = workflow.triggers
    if (!first) {
        return workflow.nodeCount > 0
            ? <p className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400"><TriangleAlertIcon className="size-3.5 shrink-0" />No trigger, so it never starts</p>
            : <p className="text-xs text-muted-foreground">Nothing here yet</p>
    }
    const Icon = first.type === "SCHEDULE_TRIGGER" ? CalendarClockIcon : first.type === "RSS_TRIGGER" ? RssIcon : first.type === "GMAIL_TRIGGER" ? InboxIcon : ZapIcon
    return (
        <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            <Icon className="size-3.5 shrink-0" />
            <span className="truncate">{first.summary}</span>
            {more.length > 0 && <span className="shrink-0">+{more.length} more</span>}
        </p>
    )
}

function LastRun({ run }: { run: WorkflowSummary["lastRun"] }) {
    if (!run) return <span className="text-xs text-muted-foreground">Never run</span>
    const meta = RUN_DOT[run.status] ?? RUN_DOT.CANCELLED
    return (
        <Link
            href={`/executions/${run.id}`}
            title={run.error ?? "Open this run"}
            className={cn("relative z-10 inline-flex min-w-0 items-center gap-1.5 rounded text-xs hover:underline", meta.text)}
        >
            <span className={cn("size-2 shrink-0 rounded-full", meta.dot)} />
            <span className="shrink-0 font-medium">{meta.label}</span>
            {run.status !== "RUNNING" && <RelativeTime date={run.startedAt} className="truncate text-muted-foreground" />}
        </Link>
    )
}

export function WorkflowCard({ workflow }: { workflow: WorkflowSummary }) {
    const router = useRouter()
    const [renaming, setRenaming] = useState(false)
    const [sharing, setSharing] = useState(false)
    const [deleting, setDeleting] = useState(false)
    const duplicate = useDuplicateWorkflow()
    const remove = useRemoveWorkflow()
    const href = `/workflows/${workflow.id}`
    // A dialog opens only once the menu has fully closed. Opened sooner, the menu (still
    // fading out under the pointer) takes focus back from the dialog's first field.
    const dialogAfterMenu = useRef<"rename" | "share" | "delete" | null>(null)

    const copy = () => duplicate.mutate({ id: workflow.id }, {
        onSuccess: (created) => toast.success(`Made a copy: ${created.name}`, {
            action: { label: "Open", onClick: () => router.push(`/workflows/${created.id}`) },
        }),
    })

    return (
        <article className={cn(
            "group relative flex flex-col rounded-xl border bg-card p-4 transition-all duration-200",
            "hover:-translate-y-0.5 hover:border-primary/35 hover:shadow-md focus-within:border-primary/35",
            (remove.isPending || duplicate.isPending) && "pointer-events-none opacity-60",
        )}>
            {/* The whole card opens the workflow; links and buttons inside sit above this. */}
            <Link href={href} prefetch className="absolute inset-0 rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50" aria-label={`Open ${workflow.name}`} />

            <div className="flex items-start justify-between gap-3">
                <StepStrip steps={workflow.steps} />
                {/* Not modal: a modal menu that opens a dialog can leave the page unclickable. */}
                <DropdownMenu modal={false}>
                    <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="relative z-10 -mt-1 -mr-1 size-8 text-muted-foreground opacity-70 group-hover:opacity-100" aria-label={`Actions for ${workflow.name}`}>
                            {duplicate.isPending || remove.isPending ? <Loader2Icon className="size-4 animate-spin" /> : <MoreHorizontalIcon className="size-4" />}
                        </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                        align="end"
                        className="w-44"
                        onCloseAutoFocus={() => {
                            if (dialogAfterMenu.current === "rename") setRenaming(true)
                            if (dialogAfterMenu.current === "share") setSharing(true)
                            if (dialogAfterMenu.current === "delete") setDeleting(true)
                            dialogAfterMenu.current = null
                        }}
                    >
                        <DropdownMenuItem asChild><Link href={href}><ArrowUpRightIcon />Open</Link></DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => { dialogAfterMenu.current = "rename" }}><PencilIcon />Rename</DropdownMenuItem>
                        <DropdownMenuItem onSelect={copy}><CopyIcon />Duplicate</DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => { dialogAfterMenu.current = "share" }}><Share2Icon />Share…</DropdownMenuItem>
                        <WhenOpen page="/executions">
                            <DropdownMenuItem asChild><Link href={`/executions?source=${workflow.id}`}><HistoryIcon />Run history</Link></DropdownMenuItem>
                        </WhenOpen>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant="destructive" onSelect={() => { dialogAfterMenu.current = "delete" }}><Trash2Icon />Delete</DropdownMenuItem>
                    </DropdownMenuContent>
                </DropdownMenu>
            </div>

            <div className="mt-4 min-w-0 space-y-1">
                <div className="flex min-w-0 items-center gap-2">
                    <h3 className="flex min-w-0 items-center gap-1 font-semibold tracking-tight transition-colors group-hover:text-primary">
                        <span className="truncate">{workflow.name}</span>
                        <ChevronRightIcon className="size-4 shrink-0 -translate-x-1 opacity-0 transition-all group-hover:translate-x-0 group-hover:opacity-100" />
                    </h3>
                    {workflow.isPublic && workflow.publicId && (
                        <Link
                            href={`/explore/${workflow.publicId}`}
                            title="Public: listed in Explore. Open its page there."
                            className="relative z-10 ml-auto inline-flex shrink-0 items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary transition-colors hover:bg-primary/15"
                        >
                            <GlobeIcon className="size-3" />Public
                        </Link>
                    )}
                </div>
                <TriggerLine workflow={workflow} />
                {workflow.forkedFrom && (
                    <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                        <GitForkIcon className="size-3.5 shrink-0" />
                        <span className="shrink-0">Forked from</span>
                        <Link href={`/explore/${workflow.forkedFrom.publicId}`} className="relative z-10 truncate text-foreground hover:underline">
                            {workflow.forkedFrom.name}
                        </Link>
                    </p>
                )}
            </div>

            <div className="mt-4 flex items-center justify-between gap-3 border-t pt-3">
                <LastRun run={workflow.lastRun} />
                {workflow.runsThisWeek > 0 && (
                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                        {workflow.runsThisWeek} run{workflow.runsThisWeek === 1 ? "" : "s"} this week
                        {workflow.failedThisWeek > 0 && <span className="text-destructive"> · {workflow.failedThisWeek} failed</span>}
                    </span>
                )}
            </div>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-1 text-[11px] text-muted-foreground/80">
                <span>{workflow.nodeCount} step{workflow.nodeCount === 1 ? "" : "s"} · edited <RelativeTime date={workflow.updatedAt} /></span>
                {workflow.isPublic && (
                    <span className="inline-flex items-center gap-2 tabular-nums">
                        <span aria-hidden>·</span>
                        <span className="inline-flex items-center gap-0.5" title={`${workflow.starCount} star${workflow.starCount === 1 ? "" : "s"}`}>
                            <StarIcon className="size-3" />{workflow.starCount}<span className="sr-only"> stars</span>
                        </span>
                        <span className="inline-flex items-center gap-0.5" title={`Forked by ${workflow.forkCount} ${workflow.forkCount === 1 ? "person" : "people"}`}>
                            <GitForkIcon className="size-3" />{workflow.forkCount}<span className="sr-only"> forks</span>
                        </span>
                    </span>
                )}
            </p>

            <RenameDialog workflow={workflow} open={renaming} onOpenChange={setRenaming} />
            <ShareWorkflowDialog workflow={workflow} open={sharing} onOpenChange={setSharing} />

            <AlertDialog open={deleting} onOpenChange={setDeleting}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Delete {workflow.name}?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This deletes the workflow and its {workflow.nodeCount} step{workflow.nodeCount === 1 ? "" : "s"}, and its triggers stop.
                            {workflow.isPublic && " It's removed from Explore too, with its stars; forks people made stay theirs."}
                            {" "}Past runs stay in Executions. This cannot be undone.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction variant="destructive" onClick={() => remove.mutate({ id: workflow.id })}>Delete workflow</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </article>
    )
}

function RenameDialog({ workflow, open, onOpenChange }: { workflow: WorkflowSummary; open: boolean; onOpenChange: (open: boolean) => void }) {
    const rename = useUpdateWorkflowName()
    const [name, setName] = useState(workflow.name)
    const [wasOpen, setWasOpen] = useState(open)
    const trimmed = name.trim()

    // Each opening starts from the current name.
    if (open !== wasOpen) {
        setWasOpen(open)
        if (open) setName(workflow.name)
    }

    const save = (event: React.FormEvent) => {
        event.preventDefault()
        if (!trimmed || trimmed === workflow.name) return onOpenChange(false)
        rename.mutate({ id: workflow.id, name: trimmed }, { onSuccess: () => onOpenChange(false) })
    }

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-md">
                <form onSubmit={save} className="space-y-4">
                    <DialogHeader>
                        <DialogTitle>Rename workflow</DialogTitle>
                        <DialogDescription>A clear name, like &ldquo;Email new leads&rdquo;, makes it easy to find later.</DialogDescription>
                    </DialogHeader>
                    <Input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} autoFocus aria-label="Workflow name" onFocus={(event) => event.target.select()} />
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
                        <Button type="submit" disabled={!trimmed || rename.isPending}>{rename.isPending ? "Saving…" : "Save"}</Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    )
}
