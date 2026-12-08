import Link from "next/link"
import { notFound } from "next/navigation"
import { AlertTriangleIcon, ArrowLeftIcon, ArrowUpRightIcon, CircleAlertIcon, MailIcon, MegaphoneIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { requireAuth } from "@/lib/auth-utils"
import { cn } from "@/lib/utils"
import { getExecutionDetail } from "@/features/executions/server/queries"
import { nodeLabel } from "@/features/executions/node-labels"
import { AutoRefresh, CopyButton, LocalDateTime } from "@/features/executions/components/history/client-bits"
import { DataView } from "@/features/executions/components/history/data-view"
import { EmailCard, type StoredEmail } from "@/features/executions/components/history/email-card"
import { PostCard } from "@/features/executions/components/history/post-card"
import { SOCIAL_NODE_TYPES, asStoredPost } from "@/features/executions/components/history/post-data"
import { StepTimeline, type TimelineStep } from "@/features/executions/components/history/step-timeline"
import { NodeIcon, RUN_STATUS, StatusBadge, formatDuration, stepStatus, triggerText, type RunStatus } from "@/features/executions/components/history/meta"
import { describeDelay, toDelayData } from "@/features/executions/components/delay/config"

type Props = { params: Promise<{ execution_id: string }> }

type PlannedNode = { id: string; type: string; label?: string; from?: { node: string; output: string }[] }
type RecordedStep = { status: string; label: string; output: unknown }

const BRANCH_LABELS: Record<string, string> = { true: "True", false: "False" }
const branchTaken = (output: unknown) =>
    output && typeof output === "object" && "branch" in output && typeof output.branch === "string" ? output.branch : undefined

/**
 * Why a planned step never ran, worked out from the connections into it. Runs from before
 * the plan recorded connections get the general message.
 */
function whyNotRun(node: PlannedNode, recorded: Map<string, RecordedStep>, status: RunStatus) {
    const links = (node.from ?? []).map((link) => ({ link, source: recorded.get(link.node) }))
    for (const { link, source } of links) {
        if (source?.status === "success" && link.output in BRANCH_LABELS) {
            const taken = branchTaken(source.output) ?? (link.output === "true" ? "false" : "true")
            return `Skipped: ${source.label} took the ${BRANCH_LABELS[taken] ?? taken} branch`
        }
    }
    for (const { link, source } of links) {
        if (source?.status === "success" && link.output === "error") return `Not needed: ${source.label} didn't fail`
    }
    if (status === "RUNNING") return "Waiting"
    if (status !== "SUCCESS") return "Not reached: the run stopped before this step"
    if (links.length && links.every(({ source }) => !source)) return "Skipped: the step before it didn't run"
    return "Not reached in this run"
}

/** A short line under steps that branch or wait: which branch an If/Else took, how long a Delay waits. */
function stepNote(step: { nodeType: string; status: string; output: unknown; settings: unknown }) {
    const branch = branchTaken(step.output)
    if (branch) return `Took the ${BRANCH_LABELS[branch] ?? branch} branch`
    if (step.nodeType === "DELAY") {
        const wait = describeDelay(toDelayData(step.settings))
        if (step.status === "running") return `Waiting ${wait}`
        if (step.status === "success") return `Waited ${wait}`
    }
    return undefined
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
    const session = await requireAuth()
    const { execution_id } = await params
    const execution = await getExecutionDetail(session.user.id, execution_id)
    if (!execution) notFound()

    const status = execution.status as RunStatus
    const plan = (Array.isArray(execution.plan) ? execution.plan : []) as PlannedNode[]
    const recorded = new Map(execution.steps.map((step) => [step.nodeId, step]))
    const running = status === "RUNNING"

    // Every planned node, in order; nodes that never started are shown as "Not run".
    const steps: TimelineStep[] = [
        ...plan.map((node) => ({ node, step: recorded.get(node.id) })),
        ...execution.steps.filter((step) => !plan.some((node) => node.id === step.nodeId)).map((step) => ({ node: undefined, step })),
    ].map(({ node, step }) => step ? {
        nodeId: step.nodeId,
        label: step.label,
        nodeType: step.nodeType,
        status: stepStatus(step.status),
        startedAt: step.startedAt.toISOString(),
        completedAt: step.completedAt?.toISOString() ?? null,
        settings: step.settings,
        input: step.input,
        output: step.output,
        error: step.error,
        email: step.email as StoredEmail | null,
        note: stepNote(step),
    } : {
        nodeId: node!.id,
        label: node!.label ?? nodeLabel(node!.type),
        nodeType: node!.type,
        status: "skipped" as const,
        note: whyNotRun(node!, recorded, status),
    })

    const emails = execution.steps.filter((step) => step.email).map((step) => ({ step, email: step.email as StoredEmail }))
    const posts = execution.steps
        .filter((step) => SOCIAL_NODE_TYPES.has(step.nodeType))
        .flatMap((step) => { const post = asStoredPost(step.input); return post ? [{ step, post }] : [] })
    const published = posts.filter(({ post }) => post.posted).length
    const failedSteps = execution.steps.filter((step) => step.status === "failed")
    const failedNode = execution.steps.find((step) => step.nodeId === execution.errorNodeId) ?? failedSteps.at(-1)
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
                {execution.workflow && (
                    <Button variant="outline" asChild>
                        <Link href={`/workflows/${execution.workflow.id}`}>Open workflow<ArrowUpRightIcon className="size-4" /></Link>
                    </Button>
                )}
            </header>

            {status === "FAILED" && (
                <div className="flex gap-3 rounded-xl border border-destructive/25 bg-destructive/5 px-4 py-3.5">
                    <CircleAlertIcon className="mt-0.5 size-5 shrink-0 text-destructive" />
                    <div className="min-w-0">
                        <p className="font-medium text-destructive">{failedNode ? `${failedNode.label} failed` : "This run failed"}</p>
                        <p className="mt-0.5 text-sm break-words text-destructive/90">{execution.error ?? failedNode?.error ?? "No error message was recorded."}</p>
                    </div>
                </div>
            )}
            {status === "SUCCESS" && failedSteps.length > 0 && (
                <div className="flex gap-3 rounded-xl border border-amber-500/30 bg-amber-500/8 px-4 py-3.5">
                    <AlertTriangleIcon className="mt-0.5 size-5 shrink-0 text-amber-600 dark:text-amber-400" />
                    <div>
                        <p className="font-medium text-amber-800 dark:text-amber-300">Finished after a failure</p>
                        <p className="mt-0.5 text-sm text-amber-800/90 dark:text-amber-300/90">
                            {failedSteps.map((step) => step.label).join(", ")} failed, and the run continued on its error path.
                        </p>
                    </div>
                </div>
            )}

            <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
                <div className="space-y-6">
                    {emails.length > 0 && (
                        <section className="space-y-3">
                            <h2 className="flex items-center gap-2 text-sm font-semibold">
                                Emails <span className="rounded-full bg-muted px-2 text-xs font-medium text-muted-foreground">{emails.length}</span>
                            </h2>
                            {emails.map(({ step, email }) => (
                                <EmailCard key={step.id} id={`email-${step.nodeId}`} email={email} stepLabel={step.label} failedReason={step.error} />
                            ))}
                        </section>
                    )}

                    {posts.length > 0 && (
                        <section className="space-y-3">
                            <h2 className="flex items-center gap-2 text-sm font-semibold">
                                Posts <span className="rounded-full bg-muted px-2 text-xs font-medium text-muted-foreground">{posts.length}</span>
                            </h2>
                            {posts.map(({ step, post }) => (
                                <PostCard key={step.id} id={`post-${step.nodeId}`} post={post} stepLabel={step.label} failedReason={step.error} />
                            ))}
                        </section>
                    )}

                    <section className="rounded-xl border bg-card p-4 sm:p-5">
                        <div className="mb-4 flex items-center justify-between">
                            <h2 className="text-sm font-semibold">Steps</h2>
                            <span className="text-xs text-muted-foreground">
                                {execution.steps.length} of {Math.max(plan.length, execution.steps.length)} ran · click a step for details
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
