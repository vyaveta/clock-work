/** A payment history as a file that Excel and Google Sheets open. Pure. */
import type { Summary } from "./summary"
import { monthsOfPayments } from "./summary"
import { digitsOf, toMajor } from "./amount"

/** A text that starts like a formula would be run by a spreadsheet, so it is kept as text. */
const cell = (value: string) => {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

const HEAD = [
  "Paid for",
  "Date",
  "Time",
  "Month",
  "Amount",
  "Currency",
  "Method",
  "Paid to",
  "UPI transaction ID",
  "Google transaction ID",
  "Note",
  "Added by",
]
const BY = { you: "You", pika: "Pika", api: "App" }

export const csvOf = (summaries: Summary[], currency: string) =>
  [
    HEAD,
    ...summaries.flatMap(({ payee, payments, months }) => {
      const went = monthsOfPayments(months)
      return payments.map((payment) => [
        payee.name,
        payment.day,
        payment.time ?? "",
        (went.get(payment.id) ?? []).map(({ month }) => month).join(" "),
        toMajor(payment.amount, currency).toFixed(digitsOf(currency)),
        currency,
        payment.method,
        payment.paidTo,
        // A long number would be shown as 4.1E+11, so a spreadsheet is told that it is text.
        payment.txn && `ID ${payment.txn}`,
        payment.google && `ID ${payment.google}`,
        payment.note,
        payment.app || BY[payment.source],
      ])
    }),
  ]
    .map((row) => row.map(cell).join(","))
    .join("\r\n")
