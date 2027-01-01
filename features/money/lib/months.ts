/** Months, and which payment paid which. Pure. */
import { isDay } from "@/features/learning/lib/dates"
import type { Payee, PayeeDraft, Payment } from "../types"

export const isMonth = (value: unknown): value is string =>
  typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value)

export const monthOf = (day: string) => day.slice(0, 7)

export function addMonths(month: string, count: number) {
  const [year, number] = month.split("-").map(Number)
  const at = year * 12 + number - 1 + count
  return `${String(Math.floor(at / 12)).padStart(4, "0")}-${String((at % 12) + 1).padStart(2, "0")}`
}

/** Negative when `to` is earlier. */
export function monthsBetween(from: string, to: string) {
  const [a, b] = [from, to].map((month) => month.split("-").map(Number))
  return (b[0] - a[0]) * 12 + b[1] - a[1]
}

/** Every month from one to the other, both included. */
export const monthsFrom = (from: string, to: string) =>
  Array.from({ length: Math.max(0, monthsBetween(from, to) + 1) }, (_, at) =>
    addMonths(from, at)
  )

export function lastDayOf(month: string) {
  const [year, number] = month.split("-").map(Number)
  return new Date(Date.UTC(year, number, 0)).getUTCDate()
}

const name = (month: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" }).format(
    new Date(`${month}-01T00:00:00Z`)
  )
/** "June 2026" */
export const longMonth = (month: string) =>
  name(month, { month: "long", year: "numeric" })
/** "Jun" */
export const shortMonth = (month: string) => name(month, { month: "short" })
/** "June", or "June 2025" when that isn't this year. */
export const monthName = (month: string, today: string) =>
  month.slice(0, 4) === today.slice(0, 4)
    ? name(month, { month: "long" })
    : longMonth(month)

/** What a month costs. */
export const rateIn = ({ rates }: Pick<PayeeDraft, "rates">, month: string) =>
  [...rates].reverse().find(({ from }) => from <= month)?.amount ??
  rates[0]?.amount ??
  0

/** The same rates with another one from a month on. */
export const withRate = (
  rates: PayeeDraft["rates"],
  from: string,
  amount: number
) =>
  [...rates.filter((rate) => rate.from !== from), { from, amount }]
    .sort((a, b) => a.from.localeCompare(b.from))
    // One that says the same as the one before it adds nothing.
    .filter((rate, at, all) => rate.amount !== all[at - 1]?.amount)

export type MonthStatus =
  | "paid"
  /** Something was paid, and something is missing. */
  | "part"
  /** Nothing was paid, and it should have been by now. */
  | "late"
  /** Nothing was paid, and there is time left. */
  | "due"

export type MonthLine = {
  month: string
  /** What it costs. */
  rate: number
  paid: number
  left: number
  /** The day it should be paid by. */
  by: string
  status: MonthStatus
  /** It is past its day, and something is still missing. */
  overdue: boolean
  /** The day the last of it was paid. Null while something is missing. */
  paidOn: string | null
  /** The payments in it. `chosen`: the person said that it is for this month. */
  parts: { payment: Payment; amount: number; chosen: boolean }[]
}

/** No one pays further ahead than this. What is left over then stays with the last month. */
const MOST_AHEAD = 24

export const inOrder = (a: Payment, b: Payment) =>
  a.day.localeCompare(b.day) ||
  (a.time ?? "").localeCompare(b.time ?? "") ||
  a.createdAt.localeCompare(b.createdAt)

/** The first month that had to be paid. */
export const startOf = (
  payee: Pick<Payee, "start">,
  payments: Payment[],
  today: string
) =>
  payee.start ??
  payments.reduce(
    (first, { day, month }) =>
      (month ?? monthOf(day)) < first ? (month ?? monthOf(day)) : first,
    monthOf(today)
  )

/**
 * Which month each payment paid for. One that says its month counts there. Every other fills the oldest month that is
 * still open, and what is left of it goes on to the next: rent that is paid on the 2nd of July pays for June while June
 * is open.
 */
export function monthsPaid(
  payee: Pick<Payee, "rates" | "start" | "until" | "dueDay">,
  payments: Payment[],
  today: string
): MonthLine[] {
  const now = monthOf(today)
  const first = startOf(payee, payments, today)
  const chosen = payments.flatMap(({ month }) => month ?? [])
  const from = chosen.reduce((a, b) => (b < a ? b : a), first)
  const last = payee.until && payee.until < now ? payee.until : now
  const to = chosen.reduce((a, b) => (b > a ? b : a), last < from ? from : last)

  const line = (month: string): MonthLine => {
    const rate = rateIn(payee, month)
    const end = lastDayOf(month)
    const day = Math.min(payee.dueDay ?? end, end)
    return {
      month,
      rate,
      paid: 0,
      left: rate,
      by: `${month}-${String(day).padStart(2, "0")}`,
      status: "due",
      overdue: false,
      paidOn: null,
      parts: [],
    }
  }
  const lines = monthsFrom(from, to).map(line)
  const put = (
    into: MonthLine,
    payment: Payment,
    amount: number,
    said: boolean
  ) => {
    into.parts.push({ payment, amount, chosen: said })
    into.paid += amount
    into.left = Math.max(0, into.rate - into.paid)
  }

  const sorted = [...payments].sort(inOrder)
  for (const payment of sorted) {
    const into =
      payment.month && lines.find(({ month }) => month === payment.month)
    if (into) put(into, payment, payment.amount, true)
  }
  for (const payment of sorted) {
    if (payment.month) continue
    let rest = payment.amount
    for (let at = 0; rest > 0; at++) {
      const ahead = at >= lines.length
      const end = payee.until ?? addMonths(now, MOST_AHEAD)
      if (ahead && lines[at - 1].month >= end) {
        put(lines[lines.length - 1], payment, rest, false)
        break
      }
      if (ahead) lines.push(line(addMonths(lines[at - 1].month, 1)))
      const open = lines[at]
      // A month from before they started isn't owed. It is only there because a payment says so.
      if (open.month < first) continue
      // Without an amount per month, a payment pays the month it was made in.
      const room = open.rate
        ? open.left
        : open.month >= monthOf(payment.day)
          ? rest
          : 0
      if (!room) continue
      const amount = Math.min(room, rest)
      put(open, payment, amount, false)
      rest -= amount
    }
  }

  return lines.map((one) => {
    const parts = one.parts.sort((a, b) => inOrder(a.payment, b.payment))
    const isPaid = one.paid > 0 && one.left === 0
    const overdue = !isPaid && one.left > 0 && one.by < today
    return {
      ...one,
      parts,
      overdue,
      status: isPaid ? "paid" : one.paid ? "part" : overdue ? "late" : "due",
      paidOn: isPaid ? (parts.at(-1)?.payment.day ?? null) : null,
    }
  })
}

/** Whether a day and a month can be read. Dates from a form, an AI or another app all pass here. */
export const isPaidDay = (value: unknown, today: string): value is string =>
  isDay(value) && value >= "1990-01-01" && value <= today
