"use client"

import { ArrowRightIcon } from "lucide-react"
import { Meter } from "@/features/learning/components/figures"
import { shortDay } from "@/features/learning/lib/dates"
import { cn } from "@/lib/utils"
import { useMoney } from "../hooks/use-money"
import { formatMoney } from "../lib/amount"
import { longMonth, monthName, shortMonth } from "../lib/months"
import type { Summary } from "../lib/summary"
import { lookOf } from "./month-strip"
import { PayeeIcon } from "./payee-icon"

/** Months that fit in one row of a card. */
const SHOWN = 6

/** What a name on the list comes to, in a few words. */
export function standing(
  { payee, paid, left, over, overdue, owed, months, payments }: Summary,
  currency: string,
  today: string
) {
  const money = (amount: number) => formatMoney(amount, currency)
  if (payee.kind === "total")
    return over
      ? `All paid, and ${money(over)} more`
      : left
        ? `${money(left)} left of ${money(payee.total ?? 0)}`
        : `All ${money(payee.total ?? 0)} paid`
  if (payee.kind === "monthly") {
    if (overdue.length === 1)
      return `${money(owed)} open for ${monthName(overdue[0].month, today)}`
    if (overdue.length)
      return `${money(owed)} open for ${overdue.length} months`
    const next = months.find(({ left }) => left > 0)
    return next
      ? `${monthName(next.month, today)} is due by ${shortDay(next.by)}`
      : "Everything is paid"
  }
  return payments.length
    ? `${money(paid)} in ${payments.length} payment${payments.length === 1 ? "" : "s"}`
    : "Nothing paid yet"
}

export function PayeeCard({
  summary,
  onOpen,
}: {
  summary: Summary
  onOpen: () => void
}) {
  const { currency, today } = useMoney()
  const { payee, paid, last, months, overdue } = summary
  const isLate = overdue.length > 0
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex h-full w-full flex-col gap-3 rounded-xl border bg-card p-4 text-left transition-colors outline-none hover:border-primary/40 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <span className="flex w-full items-center gap-3">
        <PayeeIcon name={payee.name} kind={payee.kind} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{payee.name}</span>
          <span
            className={cn(
              "block text-sm",
              isLate ? "text-destructive" : "text-muted-foreground"
            )}
          >
            {standing(summary, currency, today)}
          </span>
        </span>
        <ArrowRightIcon
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
        />
      </span>
      {payee.kind === "total" && (
        <Meter
          value={paid}
          max={payee.total ?? 0}
          label={`${payee.name}: paid so far`}
          className="w-full"
        />
      )}
      {payee.kind === "monthly" && (
        <span className="flex w-full gap-1">
          {months.slice(-SHOWN).map((line) => {
            const { label, icon: Icon, box, ink } = lookOf(line)
            return (
              <span
                key={line.month}
                title={`${longMonth(line.month)}: ${label}`}
                className={cn(
                  "flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-md border py-1 text-[11px]",
                  box
                )}
              >
                <Icon aria-hidden className={cn("size-3.5", ink)} />
                <span aria-hidden>{shortMonth(line.month)}</span>
                <span className="sr-only">
                  {longMonth(line.month)}: {label}.
                </span>
              </span>
            )
          })}
        </span>
      )}
      <span className="mt-auto text-xs text-muted-foreground">
        {last
          ? `Last paid ${formatMoney(last.amount, currency)} on ${shortDay(last.day)}`
          : "No payment yet"}
      </span>
    </button>
  )
}
