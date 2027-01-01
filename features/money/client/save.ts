/** Saving a payment history as a file on the person's device. */
import { csvOf } from "../lib/csv"
import type { Summary } from "../lib/summary"

export function saveFile(text: string, name: string, type: string) {
  const link = document.createElement("a")
  link.href = URL.createObjectURL(new Blob([text], { type }))
  link.download = name
  link.click()
  // Later, as some browsers are still reading it.
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
}

export const saveCsv = (
  summaries: Summary[],
  currency: string,
  name: string,
  today: string
) =>
  saveFile(
    // The mark in front tells Excel that it is UTF-8, or names in other scripts turn into noise.
    `\ufeff${csvOf(summaries, currency)}`,
    `${name.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "payments"}-${today}.csv`,
    "text/csv;charset=utf-8"
  )
