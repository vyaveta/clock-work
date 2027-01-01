"use client"

import { useState } from "react"
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  XAxis,
  YAxis,
} from "recharts"
import { Button } from "@/components/ui/button"
import { ChartContainer, ChartTooltip } from "@/components/ui/chart"
import { Panel } from "@/features/learning/components/figures"
import { shortDay } from "@/features/learning/lib/dates"
import { useMoney } from "../hooks/use-money"
import { formatMoney, shortMoney } from "../lib/amount"
import { niceTop } from "../lib/scale"
import { runningTotal, whenPaid, type Summary } from "../lib/summary"

const DAY = 86_400_000
const at = (day: string) => Date.parse(`${day}T00:00:00Z`)
const dayAt = (time: number) => new Date(time).toISOString().slice(0, 10)

/** How the payments climb towards the whole amount. Every step is a payment. */
export function TotalChart({
  summary: { payee, payments, left },
}: {
  summary: Summary
}) {
  const { currency, today } = useMoney()
  const [table, setTable] = useState(false)
  const steps = runningTotal(payments)
  const total = payee.total ?? 0
  if (!steps.length) return null

  const first = at(steps[0].payment.day)
  // It starts from nothing the day before, and goes on flat until today.
  const points = [
    { time: first - DAY, total: 0, payment: null },
    ...steps.map(({ payment, total }) => ({
      time: at(payment.day),
      total,
      payment,
    })),
    { time: at(today), total: steps.at(-1)!.total, payment: null },
  ]
  const top = niceTop(Math.max(total, steps.at(-1)!.total), currency)
  const from = points[0].time
  const to = Math.max(at(today), first + DAY)
  const ticks = [from, from + (to - from) / 2, to]

  return (
    <Panel
      title="On the way to the whole amount"
      hint={
        left
          ? `The dashed line is ${formatMoney(total, currency)}. ${formatMoney(left, currency)} to go.`
          : `The dashed line is ${formatMoney(total, currency)}. You are there.`
      }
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
              <th className="pb-1 font-medium">Paid on</th>
              <th className="pb-1 text-right font-medium">Amount</th>
              <th className="pb-1 text-right font-medium">Paid in all</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {[...steps].reverse().map(({ payment, total }) => (
              <tr key={payment.id} className="border-t">
                <td className="py-1">{shortDay(payment.day)}</td>
                <td className="py-1 text-right">
                  {formatMoney(payment.amount, currency)}
                </td>
                <td className="py-1 text-right">
                  {formatMoney(total, currency)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <ChartContainer
          data-pika="free"
          config={{ total: { label: "Paid", color: "var(--primary)" } }}
          className="aspect-auto h-52 w-full"
        >
          <AreaChart
            data={points}
            margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
          >
            <CartesianGrid vertical={false} strokeDasharray="3 3" />
            <XAxis
              dataKey="time"
              type="number"
              domain={[from, to]}
              ticks={ticks}
              tickFormatter={(time: number) => shortDay(dayAt(time))}
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              interval="preserveStartEnd"
            />
            <YAxis
              width={48}
              domain={[0, top]}
              ticks={[0, top / 2, top]}
              tickFormatter={(value: number) => shortMoney(value, currency)}
              tickLine={false}
              axisLine={false}
            />
            <ChartTooltip
              content={({ active, payload }) => {
                const point = payload?.[0]?.payload as
                  | (typeof points)[number]
                  | undefined
                if (!active || !point) return null
                return (
                  <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
                    <p className="font-medium">
                      {formatMoney(point.total, currency)} in all
                    </p>
                    <p className="text-muted-foreground">
                      {point.payment
                        ? `${formatMoney(point.payment.amount, currency)} on ${whenPaid(point.payment)}`
                        : point.total
                          ? "Today"
                          : "Before the first payment"}
                    </p>
                  </div>
                )
              }}
            />
            {total > 0 && (
              <ReferenceLine
                y={total}
                stroke="var(--muted-foreground)"
                strokeDasharray="5 4"
              />
            )}
            <Area
              dataKey="total"
              type="stepAfter"
              stroke="var(--color-total)"
              strokeWidth={2}
              fill="var(--color-total)"
              fillOpacity={0.12}
              isAnimationActive={false}
              dot={({ cx, cy, payload, index }) =>
                payload.payment ? (
                  <circle
                    key={index}
                    cx={cx}
                    cy={cy}
                    r={4}
                    fill="var(--color-total)"
                    stroke="var(--card)"
                    strokeWidth={2}
                  />
                ) : (
                  <g key={index} />
                )
              }
              activeDot={{ r: 5 }}
            />
          </AreaChart>
        </ChartContainer>
      )}
    </Panel>
  )
}
