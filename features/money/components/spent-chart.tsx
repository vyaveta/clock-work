"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Panel } from "@/features/learning/components/figures"
import { cn } from "@/lib/utils"
import { useMoney } from "../hooks/use-money"
import { formatMoney, shortMoney } from "../lib/amount"
import { longMonth, monthOf, shortMonth } from "../lib/months"
import { niceTop } from "../lib/scale"
import { spentByMonth } from "../lib/summary"
import type { Payment } from "../types"

/** What was paid in each of the last twelve months, as bars or as a table of the same numbers. */
export function SpentChart({
  payments,
  title = "What you paid, month by month",
}: {
  payments: Payment[]
  title?: string
}) {
  const { today, currency } = useMoney()
  const [table, setTable] = useState(false)
  const [pointed, setPointed] = useState<number | null>(null)
  const months = spentByMonth(payments, today)
  const top = niceTop(Math.max(...months.map(({ amount }) => amount)), currency)
  const now = monthOf(today)
  const shown = months[pointed ?? months.length - 1]
  const says = ({ month, amount, count }: (typeof months)[number]) =>
    `${longMonth(month)}: ${formatMoney(amount, currency)}, ${count} payment${count === 1 ? "" : "s"}`

  return (
    <Panel
      title={title}
      hint={says(shown)}
      action={
        <Button
          variant="ghost"
          size="xs"
          onClick={() => setTable(!table)}
          data-pika="free"
        >
          {table ? "Chart" : "Table"}
        </Button>
      }
    >
      {table ? (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th className="pb-1 font-medium">Month</th>
              <th className="pb-1 text-right font-medium">Payments</th>
              <th className="pb-1 text-right font-medium">Paid</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {[...months].reverse().map(({ month, amount, count }) => (
              <tr key={month} className="border-t">
                <td className="py-1">{longMonth(month)}</td>
                <td className="py-1 text-right">{count}</td>
                <td className="py-1 text-right">
                  {formatMoney(amount, currency)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div data-pika="free" className="flex gap-2">
          <div
            aria-hidden
            className="flex h-36 flex-col justify-between text-right text-[11px] leading-none text-muted-foreground tabular-nums"
          >
            <span>{shortMoney(top, currency)}</span>
            <span>{shortMoney(top / 2, currency)}</span>
            <span>{shortMoney(0, currency)}</span>
          </div>
          <div className="relative min-w-0 flex-1">
            <div
              aria-hidden
              className="absolute inset-x-0 top-1 flex h-34 flex-col justify-between"
            >
              <span className="border-t border-dashed" />
              <span className="border-t border-dashed" />
              <span className="border-t" />
            </div>
            <div className="relative flex pt-1">
              {months.map((one, index) => (
                <button
                  key={one.month}
                  type="button"
                  aria-label={says(one)}
                  onMouseEnter={() => setPointed(index)}
                  onMouseLeave={() => setPointed(null)}
                  onFocus={() => setPointed(index)}
                  onBlur={() => setPointed(null)}
                  onClick={() => setPointed(index)}
                  className="group flex min-w-0 flex-1 flex-col items-center gap-1.5 outline-none"
                >
                  <span className="flex h-34 w-full items-end justify-center px-px">
                    <span
                      className={cn(
                        "w-full max-w-6 rounded-t-[4px] bg-primary transition-opacity group-focus-visible:ring-3 group-focus-visible:ring-ring/50",
                        pointed !== null && pointed !== index && "opacity-45"
                      )}
                      style={{
                        height: one.amount
                          ? `max(2px, ${(one.amount / top) * 100}%)`
                          : 0,
                      }}
                    />
                  </span>
                  <span
                    className={cn(
                      "text-[11px] text-muted-foreground",
                      one.month === now && "font-medium text-foreground",
                      // Twelve names don't fit beside each other on a phone.
                      (months.length - 1 - index) % 2 && "max-sm:invisible"
                    )}
                  >
                    {shortMonth(one.month)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </Panel>
  )
}
