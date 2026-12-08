"use client"

import Link from "next/link"
import type { inferRouterOutputs } from "@trpc/server"
import { ChevronRightIcon, GitForkIcon, ZapIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import type { AppRouter } from "@/trpc/routers/_app"
import { RelativeTime } from "@/features/executions/components/history/client-bits"
import { StepStrip } from "@/features/workflows/components/workflow-card"
import { AuthorBadge } from "./author-badge"
import { StarButton } from "./star-button"

export type ExploreItem = inferRouterOutputs<AppRouter>["explore"]["list"]["items"][number]

const people = (count: number) => `${count} ${count === 1 ? "person" : "people"}`

/** A public workflow in a grid: its steps, what it's for, who made it, and its stars and forks. */
export function ExploreCard({ workflow }: { workflow: ExploreItem }) {
    const href = `/explore/${workflow.publicId}`
    const trigger = workflow.triggers[0]
    return (
        <article className={cn(
            "group relative flex flex-col rounded-xl border bg-card p-4 transition-all duration-200",
            "hover:-translate-y-0.5 hover:border-primary/35 hover:shadow-md focus-within:border-primary/35",
        )}>
            {/* The whole card opens the workflow's page; links and buttons inside sit above this. */}
            <Link href={href} className="absolute inset-0 rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50" aria-label={`Open ${workflow.name}`} />

            <div className="flex items-start justify-between gap-3">
                <StepStrip steps={workflow.steps} />
                <StarButton
                    publicId={workflow.publicId}
                    starred={workflow.starred}
                    count={workflow.starCount}
                    isOwner={workflow.isOwner}
                    className="relative z-10 -mt-1 -mr-1 shrink-0"
                />
            </div>

            <div className="mt-4 min-w-0 flex-1 space-y-1.5">
                <h3 className="flex items-center gap-1 font-semibold tracking-tight transition-colors group-hover:text-primary">
                    <span className="truncate">{workflow.name}</span>
                    <ChevronRightIcon className="size-4 shrink-0 -translate-x-1 opacity-0 transition-all group-hover:translate-x-0 group-hover:opacity-100" />
                </h3>
                {workflow.description ? (
                    <p className="line-clamp-2 text-sm whitespace-pre-line text-muted-foreground">{workflow.description}</p>
                ) : trigger ? (
                    <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                        <ZapIcon className="size-3.5 shrink-0" /><span className="truncate">{trigger.summary}</span>
                    </p>
                ) : null}
                {workflow.tags.length > 0 && (
                    <ul className="flex flex-wrap gap-1.5 pt-1" aria-label="Tags">
                        {workflow.tags.map((tag) => (
                            <li key={tag}>
                                <Link
                                    href={`/explore?tag=${encodeURIComponent(tag)}`}
                                    className="relative z-10 rounded-md bg-secondary px-1.5 py-0.5 text-[11px] font-medium text-secondary-foreground transition-colors hover:bg-primary/10 hover:text-primary"
                                >
                                    #{tag}
                                </Link>
                            </li>
                        ))}
                    </ul>
                )}
            </div>

            <div className="mt-4 flex items-center justify-between gap-3 border-t pt-3">
                <AuthorBadge author={workflow.author} />
                <span className="flex shrink-0 items-center gap-3 text-xs text-muted-foreground tabular-nums">
                    <span className="inline-flex items-center gap-1" title={`Forked by ${people(workflow.forkCount)}`}>
                        <GitForkIcon className="size-3.5" />{workflow.forkCount}
                        <span className="sr-only">forks</span>
                    </span>
                    <RelativeTime date={workflow.updatedAt} />
                </span>
            </div>
        </article>
    )
}
