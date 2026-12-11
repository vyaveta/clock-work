"use client"

import { Suspense, useState } from "react"
import { ErrorBoundary } from "react-error-boundary"
import type { inferRouterOutputs } from "@trpc/server"
import { AlertTriangleIcon, InboxIcon } from "lucide-react"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { UserAvatar } from "@/components/user-avatar"
import { AdminTabs } from "@/features/admin/components/admin-tabs"
import { RelativeTime } from "@/features/executions/components/history/client-bits"
import { FeedbackKind, FeedbackStatus } from "@/lib/generated/prisma/enums"
import type { AppRouter } from "@/trpc/routers/_app"
import { useSetFeedbackStatus, useSuspenseAllFeedback } from "../hooks/use-feedback"
import { Details, KindBadge, KINDS, Screenshots, STATUSES } from "./report-parts"

type Report = inferRouterOutputs<AppRouter>["feedback"]["all"][number]

export const AdminFeedback = () => (
    <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
        <header className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight">Admin</h1>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
                Bug reports and suggestions that people have sent. The status you set is shown to the sender.
            </p>
        </header>
        <AdminTabs />
        <ErrorBoundary fallback={<LoadError />}>
            <Suspense fallback={<Loading />}>
                <Inbox />
            </Suspense>
        </ErrorBoundary>
    </div>
)

function Inbox() {
    const { data } = useSuspenseAllFeedback()
    const [status, setStatus] = useState<FeedbackStatus | "ALL">(FeedbackStatus.OPEN)
    const [kind, setKind] = useState<FeedbackKind | "ALL">("ALL")

    const ofKind = data.filter((report) => kind === "ALL" || report.kind === kind)
    const shown = ofKind.filter((report) => status === "ALL" || report.status === status)
    const filters = [
        ...Object.values(FeedbackStatus).map((value) => ({ value, label: STATUSES[value].label, count: ofKind.filter((report) => report.status === value).length })),
        { value: "ALL" as const, label: "All", count: ofKind.length },
    ]

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <ToggleGroup
                    type="single"
                    variant="outline"
                    size="sm"
                    value={status}
                    onValueChange={(value) => { if (value) setStatus(value as FeedbackStatus | "ALL") }}
                    aria-label="Show by status"
                    className="flex-wrap"
                >
                    {filters.map((filter) => (
                        <ToggleGroupItem key={filter.value} value={filter.value} className="px-3">
                            {filter.label}
                            <span className="text-muted-foreground tabular-nums">{filter.count}</span>
                        </ToggleGroupItem>
                    ))}
                </ToggleGroup>
                <Select value={kind} onValueChange={(value) => setKind(value as FeedbackKind | "ALL")}>
                    <SelectTrigger size="sm" className="w-52" aria-label="Show by type"><SelectValue /></SelectTrigger>
                    <SelectContent align="end">
                        <SelectItem value="ALL">Bugs and suggestions</SelectItem>
                        {Object.values(FeedbackKind).map((value) => <SelectItem key={value} value={value}>{KINDS[value].plural} only</SelectItem>)}
                    </SelectContent>
                </Select>
            </div>

            {shown.length ? (
                <ul className="space-y-3">
                    {shown.map((report) => <ReportCard key={report.id} report={report} />)}
                </ul>
            ) : (
                <div className="flex flex-col items-center rounded-xl border border-dashed px-6 py-14 text-center">
                    <InboxIcon className="size-5 text-muted-foreground" />
                    <p className="mt-2 text-sm font-medium">{data.length ? "Nothing here" : "No reports yet"}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                        {data.length ? "Choose another status or type." : "What people send from the Feedback page shows up here."}
                    </p>
                </div>
            )}
            {data.length === 500 && <p className="text-xs text-muted-foreground">Showing the newest 500 reports.</p>}
        </div>
    )
}

function ReportCard({ report }: { report: Report }) {
    const change = useSetFeedbackStatus()

    return (
        <li className="space-y-3 rounded-xl border bg-card p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1 basis-64 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                        <KindBadge kind={report.kind} />
                        <h2 className="min-w-0 font-medium wrap-anywhere">{report.title}</h2>
                    </div>
                    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                        <UserAvatar name={report.user.name} image={report.user.image} className="size-5" />
                        <span className="font-medium text-foreground">{report.user.name}</span>
                        <a href={`mailto:${report.user.email}`} className="break-all underline-offset-4 hover:underline">{report.user.email}</a>
                        <span>· <RelativeTime date={report.createdAt} /></span>
                        {report.page && <span className="min-w-0 wrap-anywhere">· {report.page}</span>}
                    </div>
                </div>
                <Select
                    value={report.status}
                    onValueChange={(status) => change.mutate({ id: report.id, status: status as FeedbackStatus })}
                    disabled={change.isPending}
                >
                    <SelectTrigger size="sm" className="w-36" aria-label={`Status of ${report.title}`}><SelectValue /></SelectTrigger>
                    <SelectContent align="end">
                        {Object.values(FeedbackStatus).map((value) => <SelectItem key={value} value={value}>{STATUSES[value].label}</SelectItem>)}
                    </SelectContent>
                </Select>
            </div>
            <Details text={report.details} />
            <Screenshots screenshots={report.screenshots} />
        </li>
    )
}

function Loading() {
    return (
        <div className="space-y-3">
            <Skeleton className="h-8 w-96 max-w-full" />
            {Array.from({ length: 3 }, (_, index) => <Skeleton key={index} className="h-32 w-full rounded-xl" />)}
        </div>
    )
}

function LoadError() {
    return (
        <div className="flex flex-col items-center rounded-xl border border-destructive/25 bg-destructive/5 px-6 py-14 text-center">
            <AlertTriangleIcon className="size-5 text-destructive" />
            <p className="mt-2 text-sm font-medium">The reports couldn&apos;t load</p>
            <p className="mt-1 text-xs text-muted-foreground">Refresh the page to try again.</p>
        </div>
    )
}
