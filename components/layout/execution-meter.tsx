"use client"

import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { GaugeIcon, SparklesIcon } from "lucide-react"
import { Progress } from "@/components/ui/progress"
import { useSidebar } from "@/components/ui/sidebar"
import { cn } from "@/lib/utils"
import { useTRPC } from "@/trpc/client"
import { proDailyText } from "@/features/billing/copy"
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
 * A free account that the Pro plan would give more runs a day gets a link to the billing page once 80% of
 * today's runs are used (see documentation/BILLING.md); a Pro account is marked as one.
 * Hidden while the sidebar is folded to icons.
 */
export function ExecutionMeter({ signedIn, onNavigate }: { signedIn: boolean; onNavigate?: () => void }) {
    const trpc = useTRPC()
    const { state, isMobile } = useSidebar()
    const { data } = useQuery(trpc.executions.usage.queryOptions(undefined, { enabled: signedIn, refetchInterval: 60_000 }))

    if (!signedIn || !data || (state === "collapsed" && !isMobile)) return null

    const limited = data.daily.limit !== null || data.monthly.limit !== null
    // Pro is only about running more, so it is offered once the day's runs are nearly used up, not before.
    const dailyShare = shareUsed(data.daily)
    const offerUpgrade = data.upgrade !== null && dailyShare !== null && dailyShare >= 0.8
    return (
        <div className="rounded-lg border border-sidebar-border">
            <Link
                href="/executions"
                onClick={onNavigate}
                className={cn("block space-y-2 px-3 py-2.5 transition-colors hover:bg-sidebar-accent", offerUpgrade ? "rounded-t-lg" : "rounded-lg")}
                title={limited ? "Your execution limits. Open your executions." : "Your executions. Nothing limits them."}
            >
                <p className="flex items-center gap-1.5 text-xs font-medium">
                    <GaugeIcon className="size-3.5 text-sidebar-foreground/70" />
                    Executions
                    {data.plan === "pro" && (
                        <span className="ml-auto rounded-full bg-primary/12 px-1.5 py-px text-[10px] font-semibold tracking-wide text-primary uppercase">Pro</span>
                    )}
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
            {offerUpgrade && data.upgrade && (
                <Link
                    href="/billing"
                    onClick={onNavigate}
                    className="flex items-center gap-1.5 rounded-b-lg border-t border-sidebar-border px-3 py-2 text-xs font-medium text-primary transition-colors hover:bg-sidebar-accent"
                >
                    <SparklesIcon className="size-3.5 shrink-0" />
                    <span className="min-w-0 truncate">Upgrade: {proDailyText(data.upgrade.daily)}</span>
                </Link>
            )}
        </div>
    )
}
