"use client"

import { Suspense, useEffect, useState, type ReactNode } from "react"
import { ErrorBoundary } from "react-error-boundary"
import type { inferRouterOutputs } from "@trpc/server"
import {
    AlertTriangleIcon, CheckCircle2Icon, CheckIcon, GaugeIcon, Loader2Icon, ReceiptTextIcon, RefreshCwIcon, ShieldCheckIcon,
} from "lucide-react"
import { toast } from "sonner"
import { ErrorState } from "@/components/error/error-state"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { limitText } from "@/features/executions/limits"
import type { AppRouter } from "@/trpc/routers/_app"
import { PLAN_LABEL, planDetail, runsPer } from "../copy"
import { reasonLabel, statusLabel, statusTone, type StatusTone } from "../payments"
import { formatDay, formatMoney } from "../plan"
import { useSuspenseBilling, useSyncBilling } from "../hooks/use-billing"
import { ManageBillingButton, UpgradeButton } from "./billing-buttons"

type Status = inferRouterOutputs<AppRouter>["billing"]["status"]
type Payment = Status["payments"][number]

/** Polar is asked every few seconds for this long after a checkout, then the person is told to check again. */
const MAX_TRIES = 8

/**
 * Back from checkout. Polar tells Clock Work about a payment in the background, which takes a few seconds, so the
 * page asks Polar itself until the plan shows up instead of waiting for that message.
 */
function useCheckoutReturn(returning: boolean, pro: boolean) {
    const { mutate } = useSyncBilling()
    const [tries, setTries] = useState(0)
    const waiting = returning && !pro && tries < MAX_TRIES
    useEffect(() => {
        if (!waiting) return
        const timer = setTimeout(() => mutate(undefined, { onSettled: () => setTries((count) => count + 1) }), tries === 0 ? 0 : 2500)
        return () => clearTimeout(timer)
    }, [waiting, tries, mutate])
    return { waiting, slow: returning && !pro && tries >= MAX_TRIES, again: () => setTries(0) }
}

export const BillingView = ({ returning }: { returning: boolean }) => (
    <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
        <header className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight">Billing</h1>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">Your plan, what it allows, and what you have paid.</p>
        </header>
        <ErrorBoundary fallback={<ErrorState compact title="Billing couldn't load" />}>
            <Suspense fallback={<Loading />}>
                <Billing returning={returning} />
            </Suspense>
        </ErrorBoundary>
    </div>
)

function Billing({ returning }: { returning: boolean }) {
    const { data: status } = useSuspenseBilling()
    const { plan, price, limits } = status
    const checkout = useCheckoutReturn(returning, plan.pro)
    // Someone who is not paying (or no longer is) can start a subscription. Everyone else manages the one they have.
    const canBuy = !status.admin && (plan.state === "free" || plan.state === "ended")
    const canManage = !status.admin && !canBuy
    // Back from paying but not on Pro yet: the payment is being confirmed, and paying again would charge twice.
    const confirming = checkout.waiting || checkout.slow

    // Pro only raises the number of runs. Every node and credential is free for everyone.
    const freeFeatures = [
        runsPer(limits.free.daily, "day"),
        ...(limits.free.monthly === null ? [] : [runsPer(limits.free.monthly, "month")]),
        "Every node and credential, with nothing locked",
    ]
    const proFeatures = [
        runsPer(limits.pro.daily, "day"),
        ...(limits.pro.monthly === null ? [] : [runsPer(limits.pro.monthly, "month")]),
        "Everything else is the same as on Free",
        "Cancel any time. Pro stays until the period you paid for ends.",
    ]

    return (
        <div className="space-y-6">
            {returning && <CheckoutBanner pro={plan.pro} waiting={checkout.waiting} slow={checkout.slow} onAgain={checkout.again} />}

            <section className="overflow-hidden rounded-xl border bg-card">
                <div className="flex flex-wrap items-start justify-between gap-4 px-5 py-4">
                    <div className="min-w-0">
                        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Your plan</p>
                        <h2 className="mt-1 flex flex-wrap items-center gap-2 text-xl font-semibold">
                            {status.admin ? "Admin" : PLAN_LABEL[plan.state]}
                            {plan.state === "past_due" && !status.admin && <Badge variant="destructive">Action needed</Badge>}
                        </h2>
                        <p className={cn("mt-1 max-w-xl text-sm text-muted-foreground", plan.state === "past_due" && !status.admin && "text-destructive")}>
                            {status.admin ? "Admins have no limits, so there is nothing to upgrade." : planDetail(plan.state, plan.until)}
                        </p>
                    </div>
                    {canManage && (
                        <ManageBillingButton variant={plan.state === "past_due" ? "default" : "outline"}>
                            {plan.state === "past_due" ? "Update payment method" : "Manage billing"}
                        </ManageBillingButton>
                    )}
                </div>
                <dl className="grid grid-cols-2 divide-x border-t">
                    <Stat label="Runs per day" value={limitText(limits.yours.daily)} />
                    <Stat label="Runs per month" value={limitText(limits.yours.monthly)} />
                </dl>
            </section>

            {limits.custom && !status.admin && (
                <div role="note" className="flex gap-3 rounded-xl border bg-muted/40 px-4 py-3.5">
                    <GaugeIcon className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
                    <p className="text-sm text-muted-foreground">
                        An admin set a limit just for your account, so it is used instead of your plan&apos;s number. The numbers above are the ones that apply to you.
                    </p>
                </div>
            )}

            {!status.admin && (
                <div className="grid gap-4 sm:grid-cols-2">
                    <PlanOption name="Free" price={formatMoney(0, price.currency)} current={!plan.pro} features={freeFeatures} />
                    <PlanOption
                        name="Pro"
                        price={formatMoney(price.amount, price.currency)}
                        per={price.interval ? `per ${price.interval}` : undefined}
                        current={plan.pro}
                        highlight
                        features={proFeatures}
                    >
                        {canBuy && (
                            <>
                                <UpgradeButton className="w-full" disabled={confirming}>{plan.state === "ended" ? "Subscribe again" : "Upgrade to Pro"}</UpgradeButton>
                                {confirming && <p className="mt-2 text-center text-xs text-muted-foreground">Your payment is still being confirmed, so don&apos;t pay again.</p>}
                            </>
                        )}
                    </PlanOption>
                </div>
            )}

            <Payments payments={status.payments} />

            <p className="flex items-start gap-2 text-xs text-muted-foreground">
                <ShieldCheckIcon className="mt-px size-4 shrink-0" />
                Payments are handled by Polar. Clock Work never sees your card details. Tax, if any, is added at checkout.
            </p>
        </div>
    )
}

function Stat({ label, value }: { label: string; value: string }) {
    return (
        <div className="px-5 py-3">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-0.5 text-lg font-semibold tabular-nums">{value}</dd>
        </div>
    )
}

function PlanOption({ name, price, per, current, highlight, features, children }: {
    name: string
    price: string
    per?: string
    current: boolean
    highlight?: boolean
    features: string[]
    children?: ReactNode
}) {
    return (
        <div className={cn("flex flex-col rounded-xl border bg-card p-5", highlight && "border-primary/40 ring-1 ring-primary/20")}>
            <div className="flex items-center justify-between gap-2">
                <h3 className="font-medium">{name}</h3>
                {current && <Badge variant="secondary">Your plan</Badge>}
            </div>
            <p className="mt-2 text-2xl font-semibold tracking-tight">
                {price}
                {per && <span className="ml-1.5 text-sm font-normal text-muted-foreground">{per}</span>}
            </p>
            <ul className="mt-4 flex-1 space-y-2 text-sm">
                {features.map((feature) => (
                    <li key={feature} className="flex gap-2">
                        <CheckIcon className="mt-0.5 size-4 shrink-0 text-primary" />
                        <span>{feature}</span>
                    </li>
                ))}
            </ul>
            {children && <div className="mt-5">{children}</div>}
        </div>
    )
}

function CheckoutBanner({ pro, waiting, slow, onAgain }: { pro: boolean; waiting: boolean; slow: boolean; onAgain: () => void }) {
    if (pro) {
        return (
            <div role="status" className="flex gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/8 px-4 py-3.5">
                <CheckCircle2Icon className="mt-0.5 size-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <div className="min-w-0">
                    <p className="font-medium text-emerald-800 dark:text-emerald-300">You are on Pro</p>
                    <p className="mt-0.5 text-sm text-emerald-800/90 dark:text-emerald-300/90">Thank you! Your new limits are active now.</p>
                </div>
            </div>
        )
    }
    if (waiting) {
        return (
            <div role="status" className="flex gap-3 rounded-xl border bg-muted/40 px-4 py-3.5">
                <Loader2Icon className="mt-0.5 size-5 shrink-0 animate-spin text-muted-foreground" />
                <div className="min-w-0">
                    <p className="font-medium">Confirming your payment…</p>
                    <p className="mt-0.5 text-sm text-muted-foreground">This usually takes a few seconds. You can stay on this page.</p>
                </div>
            </div>
        )
    }
    if (!slow) return null
    return (
        <div role="status" className="flex flex-wrap gap-3 rounded-xl border border-amber-500/30 bg-amber-500/8 px-4 py-3.5">
            <AlertTriangleIcon className="mt-0.5 size-5 shrink-0 text-amber-600 dark:text-amber-400" />
            <div className="min-w-0 flex-1 basis-64">
                <p className="font-medium text-amber-800 dark:text-amber-300">Polar hasn&apos;t confirmed your payment yet</p>
                <p className="mt-0.5 text-sm text-amber-800/90 dark:text-amber-300/90">
                    It can take a minute. If you were charged, your plan updates by itself as soon as Polar tells us.
                </p>
            </div>
            <Button type="button" size="sm" variant="outline" onClick={onAgain}><RefreshCwIcon />Check again</Button>
        </div>
    )
}

const TONE_VARIANT: Record<StatusTone, "secondary" | "outline" | "destructive"> = {
    good: "secondary",
    refund: "outline",
    wait: "outline",
    bad: "destructive",
}

function Payments({ payments }: { payments: Payment[] }) {
    const sync = useSyncBilling()
    const check = () => sync.mutate(undefined, {
        onSuccess: () => toast.success("Up to date with Polar"),
        onError: (error) => toast.error("Could not check with Polar", { description: error.message }),
    })

    return (
        <section className="overflow-hidden rounded-xl border bg-card">
            <header className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-3">
                <h2 className="font-medium">Payments</h2>
                <Button type="button" size="sm" variant="ghost" onClick={check} disabled={sync.isPending}>
                    <RefreshCwIcon className={cn(sync.isPending && "animate-spin")} />
                    {sync.isPending ? "Checking…" : "Check with Polar"}
                </Button>
            </header>
            {payments.length ? (
                <ul className="divide-y">
                    {payments.map((payment) => <PaymentRow key={payment.id} payment={payment} />)}
                </ul>
            ) : (
                <div className="flex flex-col items-center px-6 py-10 text-center">
                    <ReceiptTextIcon className="size-5 text-muted-foreground" />
                    <p className="mt-2 text-sm font-medium">No payments yet</p>
                    <p className="mt-1 max-w-sm text-xs text-muted-foreground">Payments for Pro show up here once Polar confirms them.</p>
                </div>
            )}
        </section>
    )
}

function PaymentRow({ payment }: { payment: Payment }) {
    const reason = reasonLabel(payment.billingReason)
    return (
        <li className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3">
            <div className="min-w-0 flex-1 basis-56">
                <p className="text-sm font-medium">
                    {payment.productName ?? "Clock Work Pro"}
                    {reason && <span className="font-normal text-muted-foreground"> · {reason}</span>}
                </p>
                <p className="text-xs text-muted-foreground">
                    {formatDay(payment.createdAt)}
                    {payment.invoiceNumber && <span> · Invoice {payment.invoiceNumber}</span>}
                </p>
            </div>
            <div className="ml-auto flex items-center gap-3">
                <div className="text-right">
                    <p className="text-sm font-medium tabular-nums">{formatMoney(payment.totalAmount, payment.currency)}</p>
                    {payment.refundedAmount > 0 && (
                        <p className="text-xs text-muted-foreground tabular-nums">{formatMoney(payment.refundedAmount, payment.currency)} refunded</p>
                    )}
                </div>
                <Badge variant={TONE_VARIANT[statusTone(payment.status)]}>{statusLabel(payment.status)}</Badge>
            </div>
        </li>
    )
}

function Loading() {
    return (
        <div className="space-y-6">
            <Skeleton className="h-36 w-full rounded-xl" />
            <div className="grid gap-4 sm:grid-cols-2">
                <Skeleton className="h-60 rounded-xl" />
                <Skeleton className="h-60 rounded-xl" />
            </div>
            <Skeleton className="h-40 w-full rounded-xl" />
        </div>
    )
}
