"use client"

import Link from "next/link"
import { WhenOpen } from "@/features/sidebar/components/sidebar-context"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ArrowUpRightIcon, UserCheckIcon, WorkflowIcon } from "lucide-react"
import { toast } from "sonner"
import { ErrorState } from "@/components/error/error-state"
import { Button } from "@/components/ui/button"
import { RelativeTime } from "@/features/executions/components/history/client-bits"
import { scopeLabel } from "@/features/executions/components/history/meta"
import { useTRPC } from "@/trpc/client"
import type { ApprovalItem } from "../server/approvals"
import { ApprovalStatusBadge } from "./approval-status"
import { DecisionForm, type Answer } from "./decision-form"

/** How often the page looks for new requests while it is open. */
const REFRESH_MS = 5_000

export function ApprovalsView() {
    const trpc = useTRPC()
    const queryClient = useQueryClient()
    const list = useQuery(trpc.approvals.list.queryOptions(undefined, { refetchInterval: REFRESH_MS }))
    const decide = useMutation(trpc.approvals.decide.mutationOptions())
    // The list and the sidebar's count, whether the answer was taken or not.
    const refresh = () => queryClient.invalidateQueries(trpc.approvals.pathFilter())

    const answer = async (request: ApprovalItem, values: Answer) => {
        try {
            await decide.mutateAsync({ id: request.id, ...values })
            toast.success(values.approve ? "Approved" : "Rejected", { description: request.title })
            return undefined
        } catch (error) {
            return error instanceof Error ? error.message : "Could not send your answer."
        } finally {
            await refresh()
        }
    }

    if (list.isPending) {
        return <div className="space-y-3" aria-busy="true" aria-label="Loading">{[0, 1].map((key) => <div key={key} className="h-40 animate-pulse rounded-xl border bg-card" />)}</div>
    }
    if (list.isError && !list.data) {
        return <ErrorState error={list.error} title="Your approvals couldn't load" onRetry={() => void list.refetch()} />
    }
    const { pending, recent } = list.data

    return (
        <div className="space-y-8">
            <section aria-label="Waiting for you" className="space-y-3">
                {pending.length
                    ? pending.map((request) => <PendingCard key={request.id} request={request} onDecide={(values) => answer(request, values)} />)
                    : (
                        <div className="flex flex-col items-center rounded-xl border bg-card px-6 py-14 text-center">
                            <span className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                                <UserCheckIcon className="size-6" />
                            </span>
                            <p className="mt-4 font-medium">Nothing is waiting for you</p>
                            <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                                Add an Approval step to a workflow to have it stop and ask before it goes on. Its requests show up here.
                            </p>
                            <WhenOpen page="/workflows">
                                <Button variant="outline" className="mt-5" asChild>
                                    <Link href="/workflows"><WorkflowIcon />Open workflows</Link>
                                </Button>
                            </WhenOpen>
                        </div>
                    )}
            </section>

            {recent.length > 0 && (
                <section aria-labelledby="approvals-recent" className="space-y-3">
                    <h2 id="approvals-recent" className="text-sm font-semibold">Recent</h2>
                    <ul className="divide-y rounded-xl border bg-card">
                        {recent.map((request) => <RecentRow key={request.id} request={request} />)}
                    </ul>
                </section>
            )}
        </div>
    )
}

/** The workflow a request belongs to, with the loop item when it is one of many. */
function Source({ request }: { request: ApprovalItem }) {
    return (
        <p className="flex min-w-0 gap-1 text-xs whitespace-nowrap text-muted-foreground">
            <Link href={`/workflows/${request.workflowId}`} className="truncate font-medium text-foreground hover:underline">{request.workflow.name}</Link>
            {/* Never cut off: it tells a loop's requests apart. */}
            {request.scope && <span className="shrink-0">· {scopeLabel(request.scope)}</span>}
        </p>
    )
}

const RunLink = ({ id }: { id: string }) => (
    <WhenOpen page="/executions">
        <Link href={`/executions/${id}`} className="inline-flex shrink-0 items-center gap-0.5 text-xs text-muted-foreground hover:text-foreground hover:underline">
            See the run<ArrowUpRightIcon className="size-3" />
        </Link>
    </WhenOpen>
)

function PendingCard({ request, onDecide }: { request: ApprovalItem; onDecide: (answer: Answer) => Promise<string | undefined> }) {
    return (
        <article className="space-y-3 rounded-xl border bg-card p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                    <Source request={request} />
                    <h2 data-pika="private" className="text-base font-semibold break-words">{request.title}</h2>
                </div>
                <ApprovalStatusBadge status="PENDING" />
            </div>
            {request.details && <p data-pika="private" className="text-sm break-words whitespace-pre-wrap text-muted-foreground">{request.details}</p>}
            <DecisionForm content={request.content} editable={request.editable} onDecide={onDecide} />
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t pt-3 text-xs text-muted-foreground">
                <span>
                    Asked <RelativeTime date={request.createdAt} /> · closes <RelativeTime date={request.expiresAt} />
                    {request.emailedTo && <> · link sent to {request.emailedTo}</>}
                </span>
                {request.executionId && <RunLink id={request.executionId} />}
            </div>
        </article>
    )
}

function RecentRow({ request }: { request: ApprovalItem }) {
    return (
        <li data-pika="private" className="space-y-1.5 px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <p className="min-w-0 flex-1 truncate text-sm font-medium" title={request.title}>{request.title}</p>
                <ApprovalStatusBadge status={request.status} />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <Source request={request} />
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                    <span>
                        {request.decidedVia && <>{request.decidedVia === "email" ? "From the email link" : "In the app"} · </>}
                        <RelativeTime date={request.decidedAt ?? request.expiresAt} />
                    </span>
                    {request.executionId && <RunLink id={request.executionId} />}
                </div>
            </div>
            {request.comment && <p className="text-xs break-words text-muted-foreground">“{request.comment}”</p>}
        </li>
    )
}
