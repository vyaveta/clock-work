"use client"

import { Suspense, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ErrorBoundary, type FallbackProps } from "react-error-boundary"
import {
    AlertTriangleIcon, ArrowLeftIcon, ArrowUpRightIcon, CalendarClockIcon, GitForkIcon, InboxIcon, InfoIcon, Loader2Icon, LockIcon, RssIcon, Share2Icon, ZapIcon,
} from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { nodeLabel } from "@/features/executions/node-labels"
import { NodeIcon } from "@/features/executions/components/history/meta"
import { RelativeTime } from "@/features/executions/components/history/client-bits"
import { AuthorCard } from "@/features/people/components/author-card"
import { useForkWorkflow, useSuspensePublicWorkflow } from "../hooks/use-explore"
import { AuthorBadge } from "./author-badge"
import { ShareWorkflowDialog } from "./share-workflow-dialog"
import { StarButton } from "./star-button"
import { WorkflowPreview } from "./workflow-preview"

/* ---------- Page frame ---------- */

export function PublicWorkflowView({ publicId }: { publicId: string }) {
    return (
        <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
            <Link href="/explore" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground">
                <ArrowLeftIcon className="size-4" />Explore
            </Link>
            <ErrorBoundary FallbackComponent={PublicWorkflowError}>
                <Suspense fallback={<PublicWorkflowLoading />}>
                    <PublicWorkflow publicId={publicId} />
                </Suspense>
            </ErrorBoundary>
        </div>
    )
}

const triggerIcon = (type: string) => type === "SCHEDULE_TRIGGER" ? CalendarClockIcon : type === "RSS_TRIGGER" ? RssIcon : type === "GMAIL_TRIGGER" ? InboxIcon : ZapIcon

function PublicWorkflow({ publicId }: { publicId: string }) {
    const { data: workflow } = useSuspensePublicWorkflow(publicId)
    const router = useRouter()
    const fork = useForkWorkflow()
    const [sharing, setSharing] = useState(false)

    const forkIt = () => fork.mutate({ publicId }, {
        onSuccess: (copy) => {
            toast.success(`Forked ${copy.name}`, {
                description: "It's in your workflows, private. Choose your own credentials and accounts in the steps that need them.",
            })
            router.push(`/workflows/${copy.id}`)
        },
    })

    return (
        <>
            {workflow.isOwner && !workflow.isPublic && (
                <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-sm">
                    <LockIcon className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
                    <p className="min-w-0 flex-1">This workflow is private: only you can see this page, and it isn&apos;t listed in Explore.</p>
                    <Button size="sm" variant="outline" onClick={() => setSharing(true)}>Make public</Button>
                </div>
            )}

            <header className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 flex-1 basis-96 space-y-2">
                    <h1 className="text-2xl font-semibold tracking-tight break-words">{workflow.name}</h1>
                    {workflow.description && <p className="max-w-3xl text-sm whitespace-pre-line text-muted-foreground">{workflow.description}</p>}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs text-muted-foreground">
                        <AuthorBadge author={workflow.author} />
                        {workflow.publishedAt && <><span aria-hidden>·</span><span>Shared <RelativeTime date={workflow.publishedAt} /></span></>}
                        <span aria-hidden>·</span><span>Updated <RelativeTime date={workflow.updatedAt} /></span>
                        {workflow.forkedFrom && (
                            <>
                                <span aria-hidden>·</span>
                                <span className="inline-flex min-w-0 items-center gap-1">
                                    <GitForkIcon className="size-3.5 shrink-0" />Forked from
                                    <Link href={`/explore/${workflow.forkedFrom.publicId}`} className="truncate font-medium text-foreground hover:underline">{workflow.forkedFrom.name}</Link>
                                </span>
                            </>
                        )}
                    </div>
                    {workflow.tags.length > 0 && (
                        <ul className="flex flex-wrap gap-1.5 pt-1" aria-label="Tags">
                            {workflow.tags.map((tag) => (
                                <li key={tag}>
                                    <Link href={`/explore?tag=${encodeURIComponent(tag)}`} className="rounded-md bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground transition-colors hover:bg-primary/10 hover:text-primary">
                                        #{tag}
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                    <StarButton publicId={publicId} starred={workflow.starred} count={workflow.starCount} isOwner={workflow.isOwner} size="default" />
                    {workflow.isOwner ? (
                        <>
                            <Button variant="outline" onClick={() => setSharing(true)}><Share2Icon />Share settings</Button>
                            {workflow.workflowId && (
                                <Button asChild>
                                    <Link href={`/workflows/${workflow.workflowId}`}>Open in editor<ArrowUpRightIcon /></Link>
                                </Button>
                            )}
                        </>
                    ) : (
                        <Button onClick={forkIt} disabled={fork.isPending} title="Copy it into your own workflows">
                            {fork.isPending ? <Loader2Icon className="animate-spin" /> : <GitForkIcon />}
                            {fork.isPending ? "Forking…" : "Fork"}
                            <span className="border-l border-current/25 pl-1.5 tabular-nums">{workflow.forkCount}</span>
                            <span className="sr-only">, forked by {workflow.forkCount} {workflow.forkCount === 1 ? "person" : "people"}</span>
                        </Button>
                    )}
                </div>
            </header>

            <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
                <section className="min-w-0 space-y-2" aria-label="Steps on the canvas">
                    <WorkflowPreview nodes={workflow.graph.nodes} edges={workflow.graph.edges} className="h-[min(65vh,36rem)] min-h-80" />
                    <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
                        <InfoIcon className="mt-px size-3.5 shrink-0" />
                        Drag to look around. Steps that use someone&apos;s own credentials, accounts or files show as not set up; a fork starts without them, so you choose your own.
                    </p>
                </section>

                <aside className="space-y-4 lg:sticky lg:top-6">
                    <AuthorCard author={workflow.author} />
                    <section className="rounded-xl border bg-card p-4">
                        <h2 className="text-sm font-semibold">How it starts</h2>
                        {workflow.triggers.length ? (
                            <ul className="mt-2 space-y-1.5">
                                {workflow.triggers.map((trigger, index) => {
                                    const Icon = triggerIcon(trigger.type)
                                    return (
                                        <li key={index} className="flex items-start gap-2 text-sm text-muted-foreground">
                                            <Icon className="mt-0.5 size-3.5 shrink-0" />{trigger.summary}
                                        </li>
                                    )
                                })}
                            </ul>
                        ) : (
                            <p className="mt-2 text-sm text-muted-foreground">It has no trigger yet.</p>
                        )}

                        <h2 className="mt-5 flex items-center gap-2 text-sm font-semibold">
                            Steps <span className="rounded-full bg-muted px-2 text-xs font-medium text-muted-foreground">{workflow.nodeCount}</span>
                        </h2>
                        <ol className="mt-2 space-y-1.5">
                            {workflow.steps.map((type, index) => (
                                <li key={`${type}-${index}`} className="flex items-center gap-2 text-sm">
                                    <span className="flex size-6 shrink-0 items-center justify-center rounded-md border bg-background">
                                        <NodeIcon type={type} className="size-3.5 text-muted-foreground" />
                                    </span>
                                    {nodeLabel(type)}
                                </li>
                            ))}
                        </ol>
                    </section>
                </aside>
            </div>

            {workflow.isOwner && workflow.workflowId && (
                <ShareWorkflowDialog
                    workflow={{
                        id: workflow.workflowId,
                        name: workflow.name,
                        isPublic: workflow.isPublic,
                        publicId,
                        description: workflow.description,
                        tags: workflow.tags,
                    }}
                    open={sharing}
                    onOpenChange={setSharing}
                />
            )}
        </>
    )
}

/* ---------- Loading and errors ---------- */

function PublicWorkflowLoading() {
    return (
        <div className="space-y-6" aria-busy="true" aria-label="Loading the workflow">
            <div className="space-y-2.5">
                <Skeleton className="h-7 w-64" />
                <Skeleton className="h-4 w-full max-w-xl" />
                <Skeleton className="h-3 w-48" />
            </div>
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
                <Skeleton className="h-[min(65vh,36rem)] min-h-80 rounded-xl" />
                <div className="space-y-4">
                    <Skeleton className="h-36 rounded-xl" />
                    <Skeleton className="h-48 rounded-xl" />
                </div>
            </div>
        </div>
    )
}

function PublicWorkflowError({ error }: FallbackProps) {
    const missing = (error as { data?: { code?: string } } | null)?.data?.code === "NOT_FOUND"
    return (
        <div className="flex flex-col items-center rounded-xl border border-dashed px-6 py-16 text-center">
            <AlertTriangleIcon className="size-7 text-muted-foreground/70" />
            <p className="mt-3 font-medium">{missing ? "This workflow isn't public anymore" : "This workflow could not be loaded"}</p>
            <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                {missing ? "Its owner made it private or deleted it." : "Check your connection, then try again."}
            </p>
            <div className="mt-4 flex gap-2">
                {!missing && <Button variant="outline" size="sm" onClick={() => window.location.reload()}>Try again</Button>}
                <Button variant="outline" size="sm" asChild><Link href="/explore">Back to Explore</Link></Button>
            </div>
        </div>
    )
}
