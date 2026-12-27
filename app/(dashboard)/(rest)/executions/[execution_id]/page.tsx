import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeftIcon, ArrowUpRightIcon, MailIcon, MegaphoneIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { requirePage } from "@/lib/page-access"
import { cn } from "@/lib/utils"
import { getExecutionDetail } from "@/features/executions/server/queries"
import { buildTimeline } from "@/features/executions/lib/timeline"
import { AutoRefresh, CopyButton, LocalDateTime } from "@/features/executions/components/history/client-bits"
import { DataView } from "@/features/executions/components/history/data-view"
import { EmailCard, type StoredEmail } from "@/features/executions/components/history/email-card"
import { PostCard } from "@/features/executions/components/history/post-card"
import { SOCIAL_NODE_TYPES, asStoredPost } from "@/features/executions/components/history/post-data"
import { RunAlerts, skippedItemsOf } from "@/features/executions/components/history/run-alerts"
import { StepTimeline } from "@/features/executions/components/history/step-timeline"
import { StopRunButton } from "@/features/executions/components/history/stop-run-button"
import { NodeIcon, RUN_STATUS, StatusBadge, formatDuration, scopeLabel, stepAnchor, triggerText, type RunStatus } from "@/features/executions/components/history/meta"
import type { Metadata } from "next"

export const metadata: Metadata = { title: "Run" }

type Props = { params: Promise<{ execution_id: string }> }

/** Cards shown at first. A loop can send hundreds of emails, so the rest wait behind a toggle. */
const CARDS_SHOWN = 10

/** A step's name, with the loop item it ran for when it ran in a loop. */
const cardLabel = (step: { label: string; scope: string }) => (step.scope ? `${step.label} · ${scopeLabel(step.scope)}` : step.label)

/** A list of cards where only the first few are open and the others are behind "Show the other N". */
function CardList<T>({ items, render, what }: { items: T[]; render: (item: T) => React.ReactNode; what: string }) {
    return (
        <>
            {items.slice(0, CARDS_SHOWN).map(render)}
            {items.length > CARDS_SHOWN && (
                <details className="group">
                    <summary className="cursor-pointer text-sm font-medium text-primary marker:text-primary hover:underline">
                        Show the other {items.length - CARDS_SHOWN} {what}
                    </summary>
                    <div className="mt-3 space-y-3">{items.slice(CARDS_SHOWN).map(render)}</div>
                </details>
            )}
        </>
    )
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <div className="flex items-start justify-between gap-4 py-2.5 text-sm">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="min-w-0 text-right">{children}</dd>
        </div>
    )
}

export default async function ExecutionPage({ params }: Props) {
    const session = await requirePage("/executions")
    const { execution_id } = await params
    const execution = await getExecutionDetail(session.user.id, execution_id)
    if (!execution) notFound()

    const status = execution.status as RunStatus
    const running = status === "RUNNING"
    // Every planned node, in order; nodes that never started are shown as "Not run".
    const steps = buildTimeline(execution)

    const emails = execution.steps.filter((step) => step.email).map((step) => ({ step, email: step.email as StoredEmail }))
    const posts = execution.steps
        .filter((step) => SOCIAL_NODE_TYPES.has(step.nodeType))
        .flatMap((step) => { const post = asStoredPost(step.input); return post ? [{ step, post }] : [] })
    const published = posts.filter(({ post }) => post.posted).length
    // Steps of the main path. A loop's steps are recorded once per item (they have a scope) and shown under the loop.
    const mainSteps = execution.steps.filter((step) => step.scope === "")
    const failedSteps = mainSteps.filter((step) => step.status === "failed")
    const failedNode = mainSteps.find((step) => step.nodeId === execution.errorNodeId) ?? failedSteps.at(-1)
    const duration = formatDuration(execution.startedAt, execution.completedAt)
    const triggerData = execution.triggerData

    return (
        <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
            <AutoRefresh active={running} intervalMs={2000} />

            <Link href="/executions" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground">
                <ArrowLeftIcon className="size-4" />All executions
            </Link>

            <header className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex min-w-0 items-start gap-4">
                    <span className={cn("flex size-12 shrink-0 items-center justify-center rounded-2xl", RUN_STATUS[status].badge)}>
                        <NodeIcon type={execution.source === "campaign" ? "CAMPAIGN" : execution.triggerType} className="size-5" />
                    </span>
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2.5">
                            <h1 className="truncate text-2xl font-semibold tracking-tight">{execution.title}</h1>
                            <StatusBadge status={status} />
                        </div>
                        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                            <span>{triggerText(execution.triggerType, triggerData)}</span>
                            <span>·</span>
                            <LocalDateTime date={execution.startedAt} />
                            {duration && <><span>·</span><span>took {duration}</span></>}
                            {execution.emailCount > 0 && <><span>·</span><span className="inline-flex items-center gap-1 text-primary"><MailIcon className="size-3.5" />{execution.emailCount} email{execution.emailCount > 1 ? "s" : ""} sent</span></>}
                            {published > 0 && <><span>·</span><span className="inline-flex items-center gap-1 text-primary"><MegaphoneIcon className="size-3.5" />{published} post{published > 1 ? "s" : ""} published</span></>}
                        </p>
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    {/* The page refreshes itself while the run is going, so it shows the stop a moment later. */}
                    {running && execution.source === "workflow" && <StopRunButton runId={execution.id} />}
                    {execution.workflow && (
                        <Button variant="outline" asChild>
                            <Link href={`/workflows/${execution.workflow.id}`}>Open workflow<ArrowUpRightIcon className="size-4" /></Link>
                        </Button>
                    )}
                </div>
            </header>

            <RunAlerts status={status} error={execution.error} failedNode={failedNode} failedSteps={failedSteps} skippedItems={skippedItemsOf(steps)} />

            <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
                <div className="space-y-6">
                    {emails.length > 0 && (
                        <section className="space-y-3">
                            <h2 className="flex items-center gap-2 text-sm font-semibold">
                                Emails <span className="rounded-full bg-muted px-2 text-xs font-medium text-muted-foreground">{emails.length}</span>
                            </h2>
                            <CardList
                                items={emails}
                                what="emails"
                                render={({ step, email }) => (
                                    <EmailCard key={step.id} id={stepAnchor("email", step)} email={email} stepLabel={cardLabel(step)} failedReason={step.error} />
                                )}
                            />
                        </section>
                    )}

                    {posts.length > 0 && (
                        <section className="space-y-3">
                            <h2 className="flex items-center gap-2 text-sm font-semibold">
                                Posts <span className="rounded-full bg-muted px-2 text-xs font-medium text-muted-foreground">{posts.length}</span>
                            </h2>
                            <CardList
                                items={posts}
                                what="posts"
                                render={({ step, post }) => (
                                    <PostCard key={step.id} id={stepAnchor("post", step)} post={post} stepLabel={cardLabel(step)} failedReason={step.error} />
                                )}
                            />
                        </section>
                    )}

                    <section className="rounded-xl border bg-card p-4 sm:p-5">
                        <div className="mb-4 flex items-center justify-between">
                            <h2 className="text-sm font-semibold">Steps</h2>
                            <span className="text-xs text-muted-foreground">
                                {mainSteps.length} of {steps.length} ran · click a step for details
                            </span>
                        </div>
                        <StepTimeline steps={steps} />
                    </section>
                </div>

                <aside className="space-y-4 lg:sticky lg:top-6">
                    <section className="rounded-xl border bg-card p-4">
                        <h2 className="text-sm font-semibold">What started it</h2>
                        <p className="mb-3 flex items-center gap-1.5 text-xs text-muted-foreground">
                            <NodeIcon type={execution.triggerType} className="size-3.5" />{triggerText(execution.triggerType, triggerData)}
                        </p>
                        {triggerData && typeof triggerData === "object" && Object.keys(triggerData).length
                            ? <div className="max-h-[28rem] overflow-auto"><DataView value={triggerData} /></div>
                            : <p className="text-sm text-muted-foreground">No data came with the trigger.</p>}
                    </section>

                    <section className="rounded-xl border bg-card px-4 py-2">
                        <dl className="divide-y">
                            <Detail label="Status"><StatusBadge status={status} className="h-5 px-2" /></Detail>
                            <Detail label="Type">{execution.source === "campaign" ? "Job campaign email" : "Workflow run"}</Detail>
                            {execution.workflow && <Detail label="Workflow"><Link href={`/workflows/${execution.workflow.id}`} className="text-primary hover:underline">{execution.workflow.name}</Link></Detail>}
                            <Detail label="Started"><LocalDateTime date={execution.startedAt} /></Detail>
                            <Detail label="Finished">{execution.completedAt ? <LocalDateTime date={execution.completedAt} /> : <span className="text-muted-foreground">Still running</span>}</Detail>
                            <Detail label="Duration">{duration ?? "—"}</Detail>
                            <Detail label="Run ID">
                                <span className="inline-flex items-center gap-1">
                                    <code className="max-w-36 truncate font-mono text-xs" title={execution.inngestRunId}>{execution.inngestRunId}</code>
                                    <CopyButton value={execution.inngestRunId} label="" className="size-7 px-0" />
                                </span>
                            </Detail>
                        </dl>
                    </section>
                </aside>
            </div>
        </div>
    )
}
