"use client"

import { useState } from "react"
import { PlusIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Panel } from "@/features/learning/components/figures"
import { daysBetween, shortDay } from "@/features/learning/lib/dates"
import { cn } from "@/lib/utils"
import { useEdit } from "../hooks/use-edit"
import { useMoney } from "../hooks/use-money"
import { formatMoney } from "../lib/amount"
import { longMonth, shortMonth, type MonthLine } from "../lib/months"
import { monthProof, whenPaid, type Summary } from "../lib/summary"
import { CopyButton } from "./copy-button"
import { lookOf, MonthBadge } from "./month-strip"

const days = (count: number) => `${count} day${count === 1 ? "" : "s"}`

/** When it was paid, next to when it should have been. */
function timing({ by, paidOn, overdue }: MonthLine, today: string) {
  if (!paidOn) {
    const late = daysBetween(by, today)
    return overdue
      ? `${days(late)} past the ${shortDay(by)}`
      : `Due by ${shortDay(by)}`
  }
  const late = daysBetween(by, paidOn)
  return late > 0
    ? `${days(late)} after the ${shortDay(by)}`
    : `In time for the ${shortDay(by)}`
}

/** Every month as a tile: paid, partly paid or open. Pressing one shows which payments are in it. */
export function MonthGrid({ summary }: { summary: Summary }) {
  const { currency, today } = useMoney()
  const { writePayment } = useEdit()
  const { payee, months, overdue } = summary
  const first = overdue[0] ?? months.at(-1)
  const [picked, setPicked] = useState<string | null>(null)
  const open = months.find(({ month }) => month === picked) ?? first
  const years = [...new Set(months.map(({ month }) => month.slice(0, 4)))]
  const money = (amount: number) => formatMoney(amount, currency)
  if (!open) return null
  const paid = months.filter(({ status }) => status === "paid").length

  return (
    <Panel
      title="Month by month"
      hint={`${paid} of ${months.length} months are paid. Press a month to see its payments.`}
    >
      <div className="space-y-4">
        {years.reverse().map((year) => (
          <div key={year}>
            {years.length > 1 && (
              <h3 className="mb-1.5 text-xs font-medium text-muted-foreground">
                {year}
              </h3>
            )}
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
              {months
                .filter(({ month }) => month.startsWith(year))
                .map((line) => {
                  const { label, icon: Icon, box, ink } = lookOf(line)
                  const isOpen = line.month === open.month
                  return (
                    <li key={line.month}>
                      <button
                        type="button"
                        aria-pressed={isOpen}
                        aria-label={`${longMonth(line.month)}: ${label}, ${money(line.paid)} of ${money(line.rate)}`}
                        onClick={() => setPicked(line.month)}
                        className={cn(
                          "flex w-full flex-col gap-1 rounded-lg border p-2.5 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                          box,
                          isOpen && "ring-2 ring-ring"
                        )}
                      >
                        <span className="flex items-center justify-between text-sm font-medium">
                          {shortMonth(line.month)}
                          <Icon aria-hidden className={cn("size-4", ink)} />
                        </span>
                        <span className="truncate text-xs text-muted-foreground tabular-nums">
                          {line.paid ? money(line.paid) : label}
                        </span>
                      </button>
                    </li>
                  )
                })}
            </ul>
          </div>
        ))}
        <div className="rounded-lg bg-muted/50 p-3 sm:p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-medium">{longMonth(open.month)}</p>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
                <MonthBadge line={open} />
                {timing(open, today)}
              </p>
            </div>
            <p className="text-sm tabular-nums sm:text-right">
              <span className="font-medium">{money(open.paid)}</span>
              <span className="text-muted-foreground">
                {" "}
                of {money(open.rate)}
              </span>
              {open.left > 0 && open.paid > 0 && (
                <span className="block text-xs text-muted-foreground">
                  {money(open.left)} missing
                </span>
              )}
            </p>
          </div>
          {open.parts.length > 0 && (
            <ul className="mt-3 divide-y border-t text-sm">
              {open.parts.map(({ payment, amount, chosen }) => (
                <li key={payment.id} className="flex flex-wrap gap-x-3 py-2">
                  <span className="font-medium tabular-nums">
                    {money(amount)}
                  </span>
                  <span className="min-w-0 flex-1 basis-40 text-muted-foreground">
                    {whenPaid(payment)}
                    {amount < payment.amount &&
                      `, part of ${money(payment.amount)}`}
                    {!chosen && ", counted for the oldest open month"}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            {open.parts.length > 0 && (
              <CopyButton
                variant="outline"
                size="sm"
                text={monthProof(payee, open, currency)}
                label={`the proof for ${longMonth(open.month)}`}
              >
                Copy the proof
              </CopyButton>
            )}
            {open.left > 0 && (
              <Button
                size="sm"
                variant={open.overdue ? "default" : "outline"}
                onClick={() =>
                  writePayment({
                    draft: {
                      payee: payee.id,
                      month: open.month,
                      amount: open.left,
                    },
                  })
                }
              >
                <PlusIcon />
                Add a payment for {shortMonth(open.month)}
              </Button>
            )}
          </div>
        </div>
      </div>
    </Panel>
  )
}
