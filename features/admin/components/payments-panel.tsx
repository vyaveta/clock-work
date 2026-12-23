"use client"

import { Suspense, useEffect, useRef, useState } from "react"
import { ErrorBoundary } from "react-error-boundary"
import type { inferRouterOutputs } from "@trpc/server"
import {
    ChevronLeftIcon, ChevronRightIcon, ReceiptTextIcon, RefreshCwIcon, SearchIcon, SearchXIcon,
} from "lucide-react"
import { ErrorState } from "@/components/error/error-state"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { UserAvatar } from "@/components/user-avatar"
import { cn } from "@/lib/utils"
import { CopyButton, RelativeTime } from "@/features/executions/components/history/client-bits"
import { reasonLabel, statusLabel, statusTone, type StatusTone } from "@/features/billing/payments"
import { formatDay, formatMoney } from "@/features/billing/plan"
import type { AppRouter } from "@/trpc/routers/_app"
import { usePayments, useRefreshPayments, useSuspensePaymentSummary } from "../hooks/use-payments"
import { FIRST_PAYMENTS, type PaymentFilter } from "../payments-query"
import { AdminTabs } from "./admin-tabs"

type Payment = inferRouterOutputs<AppRouter>["admin"]["payments"]["items"][number]

const plural = (count: number, word: string) => `${count.toLocaleString("en-US")} ${word}${count === 1 ? "" : "s"}`

const COLUMNS = "@3xl:grid-cols-[minmax(0,1fr)_7.5rem_9.5rem_8.5rem]"

/** The value, once the typing has stopped for a moment, so a search isn't sent on every key. */
function useDebouncedValue<T>(value: T, ms: number) {
    const [settled, setSettled] = useState(value)
    useEffect(() => {
        const timer = setTimeout(() => setSettled(value), ms)
        return () => clearTimeout(timer)
    }, [value, ms])
    return settled
}

export const PaymentsPanel = () => (
    <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
        <header className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight">Admin</h1>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
                Every Pro payment Polar has told Clock Work about, and the account it belongs to. Polar holds the money and the card details.
            </p>
        </header>
        <AdminTabs />
        <ErrorBoundary fallback={<ErrorState compact title="The payments couldn't load" />}>
            <Suspense fallback={<Loading />}>
                <Payments />
            </Suspense>
        </ErrorBoundary>
    </div>
)

function Payments() {
    const { data: summary } = useSuspensePaymentSummary()
    const [filter, setFilter] = useState<PaymentFilter>(FIRST_PAYMENTS.filter)
    const [search, setSearch] = useState(FIRST_PAYMENTS.query)
    const [page, setPage] = useState(FIRST_PAYMENTS.page)
    const query = useDebouncedValue(search.trim(), 300)
    const refresh = useRefreshPayments()
    const { data, error, isError, isFetching, refetch } = usePayments({ filter, query, page })
    const listRef = useRef<HTMLDivElement>(null)

    const chooseFilter = (next: PaymentFilter) => {
        setFilter(next)
        setPage(1)
    }
    // The list can get shorter while it is open; the server then answers with the last page, and so does this.
    const shownPage = data?.page ?? page
    // The buttons are at the bottom of a long list, so a new page starts from its top.
    const goToPage = (next: number) => {
        setPage(next)
        listRef.current?.scrollIntoView({ block: "start" })
    }

    const filters = [
        { value: "all" as const, label: "All", count: summary.counts.all },
        { value: "paid" as const, label: "Paid", count: summary.counts.paid },
        { value: "refunded" as const, label: "Refunded", count: summary.counts.refunded },
        { value: "other" as const, label: "Other", count: summary.counts.other },
    ]
    const nothingYet = summary.counts.all === 0 && !query

    return (
        <div className="space-y-5">
            <Summary summary={summary} />

            <div className="flex flex-wrap items-center justify-between gap-3">
                <ToggleGroup
                    type="single"
                    variant="outline"
                    size="sm"
                    value={filter}
                    onValueChange={(value) => { if (value) chooseFilter(value as PaymentFilter) }}
                    aria-label="Show by status"
                >
                    {filters.map((option) => (
                        <ToggleGroupItem key={option.value} value={option.value} className="px-3">
                            {option.label}
                            <span className="text-muted-foreground tabular-nums">{option.count}</span>
                        </ToggleGroupItem>
                    ))}
                </ToggleGroup>
                <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                    <div className="relative w-full sm:w-72">
                        <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                        <Input
                            type="search"
                            value={search}
                            onChange={(event) => { setSearch(event.target.value); setPage(1) }}
                            placeholder="Search name, email, invoice or Polar ID"
                            aria-label="Search payments"
                            maxLength={100}
                            className="pl-8"
                        />
                    </div>
                    <Button type="button" variant="outline" onClick={() => refresh.mutate()} disabled={refresh.isPending}>
                        <RefreshCwIcon className={cn(refresh.isPending && "animate-spin")} />
                        {refresh.isPending ? "Reading Polar…" : "Refresh from Polar"}
                    </Button>
                </div>
            </div>

            <p className="-mt-2 text-xs text-muted-foreground">
                {summary.lastSynced ? <>Last update from Polar <RelativeTime date={summary.lastSynced} />. </> : "Nothing has come from Polar yet. "}
                Payments arrive by themselves while the webhook is set up; Refresh reads them all again.
            </p>

            {isError ? (
                <ErrorState compact error={error} title="The payments couldn't load" onRetry={() => void refetch()} />
            ) : !data ? (
                <ListSkeleton />
            ) : data.items.length ? (
                <div ref={listRef} className={cn("@container scroll-mt-16 overflow-hidden rounded-xl border bg-card transition-opacity", isFetching && "opacity-70")}>
                    <div className={cn("hidden gap-4 border-b bg-muted/40 px-4 py-2 text-xs font-medium text-muted-foreground @3xl:grid", COLUMNS)}>
                        <span>Customer</span>
                        <span>Date</span>
                        <span className="text-right">Amount</span>
                        <span>Status</span>
                    </div>
                    <ul data-pika="private" className="divide-y">
                        {data.items.map((payment) => <PaymentRow key={payment.id} payment={payment} />)}
                    </ul>
                    <footer className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-2.5 text-xs text-muted-foreground">
                        <span>{plural(data.total, "payment")}{data.pageCount > 1 ? ` · page ${shownPage} of ${data.pageCount}` : ""}</span>
                        {data.pageCount > 1 && (
                            <div className="flex items-center gap-1">
                                <Button type="button" variant="outline" size="sm" disabled={shownPage <= 1 || isFetching} onClick={() => goToPage(shownPage - 1)}>
                                    <ChevronLeftIcon />Previous
                                </Button>
                                <Button type="button" variant="outline" size="sm" disabled={shownPage >= data.pageCount || isFetching} onClick={() => goToPage(shownPage + 1)}>
                                    Next<ChevronRightIcon />
                                </Button>
                            </div>
                        )}
                    </footer>
                </div>
            ) : (
                <div className="flex flex-col items-center rounded-xl border border-dashed px-6 py-14 text-center">
                    {nothingYet ? <ReceiptTextIcon className="size-5 text-muted-foreground" /> : <SearchXIcon className="size-5 text-muted-foreground" />}
                    <p className="mt-2 text-sm font-medium">{nothingYet ? "No payments yet" : "No payment matches"}</p>
                    <p className="mt-1 max-w-md text-xs text-muted-foreground">
                        {nothingYet
                            ? "When someone pays for Pro it shows up here. If people paid before the webhook was set up, press Refresh from Polar to bring them in."
                            : query
                                ? `Nothing found for “${query}”. Search looks at names, emails, invoice numbers and Polar IDs.`
                                : "Choose another filter to see the rest."}
                    </p>
                </div>
            )}
        </div>
    )
}

/* ---------- At a glance ---------- */

type PaymentSummary = inferRouterOutputs<AppRouter>["admin"]["paymentSummary"]

function Tile({ label, hint, children }: { label: string; hint: string; children: React.ReactNode }) {
    return (
        <div className="rounded-xl border bg-card px-4 py-3">
            <p className="text-xs font-medium text-muted-foreground">{label}</p>
            <div className="mt-1.5 space-y-0.5">{children}</div>
            <p className="mt-1 text-xs text-pretty text-muted-foreground">{hint}</p>
        </div>
    )
}

/** One amount per currency, the biggest first. Nothing yet shows a dash. */
function Money({ amounts }: { amounts: string[] }) {
    if (!amounts.length) return <p className="text-2xl font-semibold tracking-tight text-muted-foreground">—</p>
    return (
        <>
            {amounts.map((amount, index) => (
                <p key={amount} className={cn("font-semibold tracking-tight tabular-nums", index === 0 ? "text-2xl" : "text-base text-muted-foreground")}>{amount}</p>
            ))}
        </>
    )
}

function Summary({ summary }: { summary: PaymentSummary }) {
    const { currencies, proAccounts, canceling, pastDue } = summary
    const paidOrders = currencies.reduce((sum, row) => sum + row.paidOrders, 0)
    const accounts = [
        canceling ? `${canceling} not renewing` : "",
        pastDue ? `${pastDue} payment failed` : "",
    ].filter(Boolean)

    return (
        <section className="space-y-2">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Tile label="Paid by customers" hint={paidOrders ? `${plural(paidOrders, "paid order")}, so far` : "No paid orders yet"}>
                    <Money amounts={currencies.map((row) => formatMoney(row.collected, row.currency))} />
                </Tile>
                <Tile label="This month" hint="Since the 1st, UTC">
                    <Money amounts={currencies.map((row) => formatMoney(row.thisMonth, row.currency))} />
                </Tile>
                <Tile label="Refunded" hint="Given back to customers">
                    <Money amounts={currencies.map((row) => formatMoney(row.refunded, row.currency))} />
                </Tile>
                <Tile label="Accounts on Pro" hint={accounts.length ? accounts.join(" · ") : proAccounts ? "All of them renew" : "Nobody has Pro yet"}>
                    <p className={cn("text-2xl font-semibold tracking-tight tabular-nums", !proAccounts && "text-muted-foreground")}>{proAccounts}</p>
                </Tile>
            </div>
            <p className="text-xs text-muted-foreground">
                Amounts are what customers paid, with tax, before Polar&apos;s fees. What you keep is shown in your Polar dashboard.
            </p>
        </section>
    )
}

/* ---------- Payments ---------- */

const TONE_VARIANT: Record<StatusTone, "default" | "secondary" | "outline" | "destructive"> = {
    good: "default",
    refund: "secondary",
    wait: "outline",
    bad: "destructive",
}

/** A Polar ID, shortened to fit, with a button that copies all of it. */
function PolarId({ label, value }: { label: string; value: string }) {
    const short = value.length > 14 ? `${value.slice(0, 8)}…${value.slice(-4)}` : value
    return (
        <span className="inline-flex items-center gap-0.5">
            <span>{label}</span>
            <code className="rounded bg-muted px-1 py-px font-mono text-[11px]" title={value}>{short}</code>
            <CopyButton value={value} label="" className="h-5 px-1" />
        </span>
    )
}

function PaymentRow({ payment }: { payment: Payment }) {
    const { account } = payment
    const name = account?.name ?? payment.customerName ?? "Unknown customer"
    const email = account?.email ?? payment.customerEmail
    // They paid with another address than the one they signed up with.
    const paidAs = account && payment.customerEmail && payment.customerEmail.toLowerCase() !== account.email.toLowerCase() ? payment.customerEmail : null
    const reason = reasonLabel(payment.billingReason)
    const net = payment.totalAmount - payment.taxAmount

    return (
        <li className={cn("grid grid-cols-[minmax(0,1fr)] items-start gap-x-4 gap-y-2 px-4 py-3", COLUMNS)}>
            <div className="flex min-w-0 items-start gap-3">
                <UserAvatar name={name} image={account?.image} className="size-9" />
                <div className="min-w-0 space-y-0.5">
                    <p className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
                        <span className="min-w-0 truncate font-medium">{name}</span>
                        {!account && <Badge variant="outline">No account matched</Badge>}
                    </p>
                    {email && <p className="truncate text-sm text-muted-foreground">{email}</p>}
                    {paidAs && <p className="truncate text-xs text-muted-foreground">Paid as {paidAs}</p>}
                    <p className="text-xs text-muted-foreground">
                        {[payment.productName, reason, payment.invoiceNumber ? `Invoice ${payment.invoiceNumber}` : ""].filter(Boolean).join(" · ")}
                    </p>
                    <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                        <PolarId label="Order" value={payment.polarOrderId} />
                        {payment.polarSubscriptionId && <PolarId label="Subscription" value={payment.polarSubscriptionId} />}
                    </p>
                </div>
            </div>

            <div className="text-sm @3xl:pt-0.5">
                <p><RelativeTime date={payment.createdAt} /></p>
                <p className="text-xs text-muted-foreground">{formatDay(payment.createdAt)}</p>
            </div>

            <div className="text-sm tabular-nums @3xl:text-right">
                <p className="font-medium">{formatMoney(payment.totalAmount, payment.currency)}</p>
                {payment.taxAmount > 0 && (
                    <p className="text-xs text-muted-foreground">{formatMoney(net, payment.currency)} + {formatMoney(payment.taxAmount, payment.currency)} tax</p>
                )}
                {payment.discountAmount > 0 && (
                    <p className="text-xs text-muted-foreground">{formatMoney(payment.discountAmount, payment.currency)} discount</p>
                )}
                {payment.refundedAmount > 0 && (
                    <p className="text-xs text-amber-700 dark:text-amber-400">{formatMoney(payment.refundedAmount, payment.currency)} refunded</p>
                )}
            </div>

            <div>
                <Badge variant={TONE_VARIANT[statusTone(payment.status)]}>{statusLabel(payment.status)}</Badge>
            </div>
        </li>
    )
}

/* ---------- Loading and errors ---------- */

function ListSkeleton() {
    return (
        <div className="divide-y rounded-xl border bg-card">
            {Array.from({ length: 4 }, (_, index) => (
                <div key={index} className="flex items-center gap-3 px-4 py-3">
                    <Skeleton className="size-9 rounded-full" />
                    <div className="space-y-2">
                        <Skeleton className="h-3.5 w-40" />
                        <Skeleton className="h-3 w-56" />
                    </div>
                </div>
            ))}
        </div>
    )
}

function Loading() {
    return (
        <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {Array.from({ length: 4 }, (_, index) => (
                    <div key={index} className="space-y-2.5 rounded-xl border bg-card px-4 py-3">
                        <Skeleton className="h-3 w-24" />
                        <Skeleton className="h-7 w-20" />
                        <Skeleton className="h-3 w-28" />
                    </div>
                ))}
            </div>
            <Skeleton className="h-8 w-80" />
            <ListSkeleton />
        </div>
    )
}
