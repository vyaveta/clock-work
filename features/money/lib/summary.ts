/** What someone's payments add up to. An AI is never asked to add: it is told these numbers. Pure. */
import { longDay } from "@/features/learning/lib/dates"
import type { Ledger, Payee, Payment } from "../types"
import { formatMoney } from "./amount"
import {
  addMonths,
  inOrder,
  longMonth,
  monthOf,
  monthsFrom,
  monthsPaid,
  type MonthLine,
} from "./months"

const sum = (payments: Payment[]) =>
  payments.reduce((total, { amount }) => total + amount, 0)

export type Summary = {
  payee: Payee
  /** The newest first. */
  payments: Payment[]
  paid: number
  /** For "total": what is missing. */
  left: number
  /** For "total": what was paid on top. */
  over: number
  /** For "monthly", the oldest first. */
  months: MonthLine[]
  /** For "monthly": months that are past their day with something missing. */
  overdue: MonthLine[]
  /** What should have been paid by now, and wasn't. */
  owed: number
  last: Payment | null
}

export function summarize(
  payee: Payee,
  all: Payment[],
  today: string
): Summary {
  const payments = all
    .filter((payment) => payment.payee === payee.id)
    .sort((a, b) => inOrder(b, a))
  const paid = sum(payments)
  const total = payee.kind === "total" ? (payee.total ?? 0) : 0
  const months =
    payee.kind === "monthly" ? monthsPaid(payee, payments, today) : []
  const overdue = months.filter((month) => month.overdue)
  return {
    payee,
    payments,
    paid,
    left: Math.max(0, total - paid),
    over: total ? Math.max(0, paid - total) : 0,
    months,
    overdue,
    owed: overdue.reduce((left, month) => left + month.left, 0),
    last: payments[0] ?? null,
  }
}

/** Everyone on the list: first who is owed something, then who was paid last. */
export const summarizeAll = ({ payees, payments }: Ledger, today: string) =>
  payees
    .map((payee) => summarize(payee, payments, today))
    .sort(
      (a, b) =>
        Number(b.overdue.length > 0) - Number(a.overdue.length > 0) ||
        (b.last?.day ?? b.payee.createdAt.slice(0, 10)).localeCompare(
          a.last?.day ?? a.payee.createdAt.slice(0, 10)
        )
    )

export type Spent = { month: string; amount: number; count: number }

/** What left the wallet in each of the last months, by the day it was paid, whichever month it was for. */
export function spentByMonth(
  payments: Payment[],
  today: string,
  count = 12
): Spent[] {
  const now = monthOf(today)
  const months = new Map(
    monthsFrom(addMonths(now, 1 - count), now).map((month) => [
      month,
      { month, amount: 0, count: 0 },
    ])
  )
  for (const { day, amount } of payments) {
    const month = months.get(monthOf(day))
    if (!month) continue
    month.amount += amount
    month.count++
  }
  return [...months.values()]
}

/** What was paid up to each payment, for a line that only goes up. The oldest first. */
export function runningTotal(payments: Payment[]) {
  let total = 0
  return [...payments]
    .sort(inOrder)
    .map((payment) => ({ payment, total: (total += payment.amount) }))
}

/** "18:20" as "6:20 pm". */
export function clockTime(time: string) {
  const [hours, minutes] = time.split(":").map(Number)
  return `${hours % 12 || 12}:${String(minutes).padStart(2, "0")} ${hours < 12 ? "am" : "pm"}`
}

export const whenPaid = ({ day, time }: Pick<Payment, "day" | "time">) =>
  time ? `${longDay(day)}, ${clockTime(time)}` : longDay(day)

/** The months a payment went to, by its id. */
export function monthsOfPayments(months: MonthLine[]) {
  const found = new Map<string, { month: string; chosen: boolean }[]>()
  for (const { month, parts } of months)
    for (const { payment, chosen } of parts)
      found.set(payment.id, [
        ...(found.get(payment.id) ?? []),
        { month, chosen },
      ])
  return found
}

/** A payment as a few lines of text, to send to whoever says that it never came. */
export const proofOf = (
  payee: Payee,
  payment: Payment,
  currency: string,
  months: string[] = []
) =>
  [
    `${formatMoney(payment.amount, currency)} paid for ${payee.name}${months.length ? `, ${months.map(longMonth).join(" and ")}` : ""}`,
    `Date: ${whenPaid(payment)}`,
    payment.method && `Paid with: ${payment.method}`,
    payment.paidTo && `Paid to: ${payment.paidTo}`,
    payment.txn && `UPI transaction ID: ${payment.txn}`,
    payment.google && `Google transaction ID: ${payment.google}`,
  ]
    .filter(Boolean)
    .join("\n")

/** What a month has of payments, for the one who asks about it. */
export const monthProof = (payee: Payee, line: MonthLine, currency: string) =>
  [
    `${payee.name}, ${longMonth(line.month)}: ${formatMoney(line.paid, currency)} of ${formatMoney(line.rate, currency)} paid`,
    ...line.parts.map(({ payment, amount }) =>
      [
        `- ${formatMoney(amount, currency)} on ${whenPaid(payment)}`,
        payment.method,
        payment.txn && `UPI ${payment.txn}`,
        payment.google && `Google ${payment.google}`,
      ]
        .filter(Boolean)
        .join(", ")
    ),
  ].join("\n")
