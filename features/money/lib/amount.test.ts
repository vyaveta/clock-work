import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  amountsIn,
  formatMoney,
  parseAmount,
  shortMoney,
  toMajor,
  toMinor,
} from "./amount"

const rupees = (text: string) => {
  const minor = parseAmount(text, "INR")
  return minor === null ? null : toMajor(minor, "INR")
}

describe("amounts", () => {
  it("reads what people type", () => {
    const all: [string, number | null][] = [
      ["22000", 22000],
      ["22,000", 22000],
      ["1,50,000", 150000],
      ["₹1,000.50", 1000.5],
      ["Rs. 500/-", 500],
      ["22k", 22000],
      ["22K", 22000],
      ["1.5 lakh", 150000],
      ["2 crore", 20000000],
      ["500 rupees", 500],
      ["५००", 500],
      ["൧൦൦൦", 1000],
      ["99,5", 99.5],
      ["0", null],
      ["", null],
      ["abc", null],
      ["12 34 x 5", null],
      ["99999999999999999", null],
    ]
    for (const [text, wanted] of all)
      assert.equal(rupees(text), wanted, JSON.stringify(text))
  })

  it("counts in the smallest unit, whatever the currency", () => {
    assert.equal(toMinor(19.99, "INR"), 1999)
    assert.equal(parseAmount("1,500", "JPY"), 1500)
    assert.equal(parseAmount("1.250", "KWD"), 1250)
    assert.equal(parseAmount("1.234,50", "EUR"), 123450)
  })

  it("writes them the way the country does", () => {
    assert.equal(formatMoney(15000000, "INR"), "₹1,50,000")
    assert.equal(formatMoney(9950, "INR"), "₹99.50")
    assert.equal(formatMoney(15000000, "USD"), "$150,000")
    assert.equal(shortMoney(2200000, "INR"), "₹22K")
    assert.equal(shortMoney(15000000, "INR"), "₹1.5L")
    assert.equal(shortMoney(0, "INR"), "₹0")
  })

  it("finds every amount in what someone said", () => {
    const has = (said: string, major: number) =>
      assert.ok(
        amountsIn(said, "INR").has(toMinor(major, "INR")),
        `${major} in “${said}”`
      )
    has("I gave the dentist 500 today", 500)
    has("paid 1k for it", 1000)
    has("it is 22K in all, and I paid 1,000.", 22000)
    has("it is 22K in all, and I paid 1,000.", 1000)
    has("one thousand five hundred rupees", 1500)
    has("twenty two thousand", 22000)
    has("five hundred", 500)
    has("a thousand and five hundred, or 1.5 lakh", 150000)
    has("₹12000/- rent", 12000)
    assert.ok(!amountsIn("the dentist again", "INR").size)
    assert.ok(!amountsIn("I paid 500", "INR").has(toMinor(5000, "INR")))
  })
})
