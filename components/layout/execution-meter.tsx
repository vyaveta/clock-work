"use client"

import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { GaugeIcon } from "lucide-react"
import { Progress } from "@/components/ui/progress"
import { useSidebar } from "@/components/ui/sidebar"
import { cn } from "@/lib/utils"
import { useTRPC } from "@/trpc/client"
import { formatCount, shareUsed, type Period, type PeriodUsage } from "@/features/executions/limits"

/** Where the reset happens for this person: a day ends at their own clock's time for midnight UTC. */
function resetText(period: Period, resetsAt: Date) {
    return period === "day"
        ? resetsAt.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
        : resetsAt.toLocaleDateString([], { month: "short", day: "numeric" })
}

function MeterRow({ label, period, usage }: { label: string; period: Period; usage: PeriodUsage }) {
    const share = shareUsed(usage)
    const full = share !== null && share >= 1
    const near = share !== null && share >= 0.8 && !full
    return (
        <div className="space-y-1">
            <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="truncate text-sidebar-foreground/70">{label}</span>
                <span className={cn("shrink-0 font-medium tabular-nums", full && "text-destructive", near && "text-amber-700 dark:text-amber-400")}>
                    {usage.limit === null ? formatCount(usage.used) : `${formatCount(usage.used)} / ${formatCount(usage.limit)}`}
                </span>
            </div>
            {share !== null && (
                <Progress
                    value={share * 100}
                    aria-label={label}
                    className={cn(
                        "h-1 bg-sidebar-border",
                        full && "[&_[data-slot=progress-indicator]]:bg-destructive",
                        near && "[&_[data-slot=progress-indicator]]:bg-amber-500",
                    )}
                />
            )}
            {full && (
                <p className="text-[11px] leading-tight text-sidebar-foreground/70">
                    {/* A limit of 0 never comes back by itself: an admin has switched running off. */}
                    {usage.limit === 0 ? "Running workflows is switched off for your account." : `Limit reached. Resets ${period === "day" ? "at" : "on"} ${resetText(period, usage.resetsAt)}.`}
                </p>
            )}
        </div>
    )
}

/**
 * How many runs the signed-in person has started today and this month, against their limits
 * (see documentation/EXECUTION_LIMITS.md). Admins have no limits, so theirs is only a count.
 * Hidden while the sidebar is folded to icons.
 */
export function ExecutionMeter({ signedIn, onNavigate }: { signedIn: boolean; onNavigate?: () => void }) {
    const trpc = useTRPC()
    const { state, isMobile } = useSidebar()
    const { data } = useQuery(trpc.executions.usage.queryOptions(undefined, { enabled: signedIn, refetchInterval: 60_000 }))

    if (!signedIn || !data || (state === "collapsed" && !isMobile)) return null

    const limited = data.daily.limit !== null || data.monthly.limit !== null
    return (
        <Link
            href="/executions"
            onClick={onNavigate}
            className="block space-y-2 rounded-lg border border-sidebar-border px-3 py-2.5 transition-colors hover:bg-sidebar-accent"
            title={limited ? "Your execution limits. Open your executions." : "Your executions. Nothing limits them."}
        >
            <p className="flex items-center gap-1.5 text-xs font-medium">
                <GaugeIcon className="size-3.5 text-sidebar-foreground/70" />
                Executions
            </p>
            {data.admin || !limited ? (
                <MeterRow label="Today" period="day" usage={{ ...data.daily, limit: null }} />
            ) : (
                <div className="space-y-2">
                    {data.daily.limit !== null && <MeterRow label="Today" period="day" usage={data.daily} />}
                    {data.monthly.limit !== null && <MeterRow label="This month" period="month" usage={data.monthly} />}
                </div>
            )}
            {(data.admin || !limited) && <p className="text-[11px] leading-tight text-sidebar-foreground/70">{data.admin ? "Admins have no limit." : "No limit applies to you."}</p>}
        </Link>
    )
}
