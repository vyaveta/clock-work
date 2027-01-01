import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { Payment } from "../types"
import {
  addMonths,
  lastDayOf,
  monthsBetween,
  monthsPaid,
  rateIn,
  withRate,
} from "./months"

let ids = 0
export const paid = (
  day: string,
  amount: number,
  more: Partial<Payment> = {}
): Payment => ({
  id: `p${++ids}`,
  payee: "rent",
  amount,
  day,
  time: null,
  month: null,
  method: "",
  txn: "",
  google: "",
  paidTo: "",
  note: "",
  source: "you",
  app: "",
  file: null,
  createdAt: "",
  updatedAt: "",
  ...more,
})

const RENT = {
  rates: [{ from: "2026-05", amount: 12000 }],
  start: "2026-05",
  until: null,
  dueDay: 5,
}
const short = (lines: ReturnType<typeof monthsPaid>) =>
  lines.map(({ month, status, paidOn }) =>
    [month, status, paidOn].filter(Boolean).join(" ")
  )

describe("months", () => {
  it("counts them", () => {
    assert.equal(addMonths("2026-11", 3), "2027-02")
    assert.equal(addMonths("2026-01", -1), "2025-12")
    assert.equal(monthsBetween("2025-11", "2026-02"), 3)
    assert.equal(lastDayOf("2028-02"), 29)
  })

  it("fills the oldest open month first, however late it was paid", () => {
    // The 20th of one month, the 2nd of another and the 5th of another.
    const lines = monthsPaid(
      RENT,
      [
        paid("2026-05-20", 12000),
        paid("2026-07-02", 12000),
        paid("2026-08-05", 12000),
      ],
      "2026-08-20"
    )
    assert.deepEqual(short(lines), [
      "2026-05 paid 2026-05-20",
      "2026-06 paid 2026-07-02",
      "2026-07 paid 2026-08-05",
      "2026-08 late",
    ])
  })

  it("leaves a payment in the month that the person named", () => {
    const lines = monthsPaid(
      RENT,
      [
        paid("2026-05-04", 12000),
        paid("2026-07-02", 12000, { month: "2026-07" }),
      ],
      "2026-07-03"
    )
    assert.deepEqual(short(lines), [
      "2026-05 paid 2026-05-04",
      "2026-06 late",
      "2026-07 paid 2026-07-02",
    ])
  })

  it("pays a month in parts, and goes on into the next", () => {
    const lines = monthsPaid(
      RENT,
      [paid("2026-05-03", 5000), paid("2026-05-09", 10000)],
      "2026-06-02"
    )
    assert.deepEqual(
      lines.map(({ paid, left, status }) => [paid, left, status]),
      [
        [12000, 0, "paid"],
        [3000, 9000, "part"],
      ]
    )
    assert.equal(lines[1].overdue, false)
    assert.deepEqual(
      lines[0].parts.map(({ amount }) => amount),
      [5000, 7000]
    )
  })

  it("is late only after the day", () => {
    const on = (today: string) => monthsPaid(RENT, [], today).at(-1)!.status
    assert.equal(on("2026-05-05"), "due")
    assert.equal(on("2026-05-06"), "late")
    // Without a day it is the last of the month.
    assert.equal(
      monthsPaid({ ...RENT, dueDay: null }, [], "2026-05-31")[0].by,
      "2026-05-31"
    )
    assert.equal(
      monthsPaid({ ...RENT, start: "2026-02", dueDay: 31 }, [], "2026-05-31")[0]
        .by,
      "2026-02-28"
    )
  })

  it("counts months that are paid ahead", () => {
    const lines = monthsPaid(RENT, [paid("2026-05-01", 36000)], "2026-05-02")
    assert.deepEqual(short(lines), [
      "2026-05 paid 2026-05-01",
      "2026-06 paid 2026-05-01",
      "2026-07 paid 2026-05-01",
    ])
    // A slip of the finger doesn't make a list without an end.
    assert.ok(
      monthsPaid(RENT, [paid("2026-05-01", 1e12)], "2026-05-02").length < 30
    )
  })

  it("keeps the old rent for the old months", () => {
    const rates = withRate(RENT.rates, "2026-07", 13000)
    assert.equal(rateIn({ rates }, "2026-06"), 12000)
    assert.equal(rateIn({ rates }, "2026-09"), 13000)
    assert.deepEqual(withRate(rates, "2026-07", 12000), RENT.rates)
    const lines = monthsPaid(
      { ...RENT, rates },
      [paid("2026-05-01", 24000), paid("2026-07-01", 12000)],
      "2026-07-09"
    )
    assert.deepEqual(
      lines.map(({ left }) => left),
      [0, 0, 1000]
    )
  })

  it("stops with the last month", () => {
    const ended = { ...RENT, until: "2026-06" }
    const lines = monthsPaid(ended, [paid("2026-05-01", 50000)], "2026-09-01")
    assert.deepEqual(
      lines.map(({ month }) => month),
      ["2026-05", "2026-06"]
    )
    assert.equal(
      lines.reduce((sum, { paid }) => sum + paid, 0),
      50000
    )
  })

  it("starts with the first payment when nobody said when", () => {
    const lines = monthsPaid(
      { ...RENT, start: null },
      [paid("2026-06-20", 12000)],
      "2026-07-01"
    )
    assert.deepEqual(short(lines), ["2026-06 paid 2026-06-20", "2026-07 due"])
  })

  it("never loses money, whatever was paid", () => {
    for (let round = 0; round < 300; round++) {
      const random = (most: number) => Math.floor(Math.random() * most)
      const payments = Array.from({ length: random(12) }, () =>
        paid(
          `2026-${String(1 + random(9)).padStart(2, "0")}-${String(1 + random(28)).padStart(2, "0")}`,
          1 + random(40000),
          random(3)
            ? {}
            : { month: `2026-${String(1 + random(12)).padStart(2, "0")}` }
        )
      )
      const payee = {
        ...RENT,
        start: random(2) ? null : "2026-04",
        until: random(3) ? null : "2026-06",
      }
      const lines = monthsPaid(payee, payments, "2026-08-15")
      const sum = (all: { amount: number }[]) =>
        all.reduce((total, { amount }) => total + amount, 0)
      assert.equal(sum(lines.flatMap(({ parts }) => parts)), sum(payments))
      assert.deepEqual(
        lines.map(({ month }) => month),
        [...new Set(lines.map(({ month }) => month))].sort()
      )
    }
  })
})
