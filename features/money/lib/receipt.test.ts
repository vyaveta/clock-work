import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { isOddUpi, readSeen, readWhen } from "./receipt"

const TODAY = "2026-06-21"
const read = (given: object | string) =>
  readSeen(typeof given === "string" ? given : JSON.stringify(given), {
    today: TODAY,
    currency: "INR",
    by: "Gemini",
  })

describe("reading a receipt", () => {
  it("understands dates and times as the apps write them", () => {
    const all: [string, string | null, string | null][] = [
      ["20 Jun 2026, 6:20 pm", "2026-06-20", "18:20"],
      ["6:20 pm on 20 Jun 2026", "2026-06-20", "18:20"],
      ["June 20, 2026 at 12:05 AM", "2026-06-20", "00:05"],
      ["20/06/2026 18:20:33", "2026-06-20", "18:20"],
      ["2026-06-20T09:05", "2026-06-20", "09:05"],
      ["20th June, 2026 12:00 PM", "2026-06-20", "12:00"],
      ["20 Jun, 6:20 pm", "2026-06-20", "18:20"],
      // No year: the last time that day was.
      ["30 Dec, 6:20 pm", "2025-12-30", "18:20"],
      ["Today, 09:15 am", "2026-06-21", "09:15"],
      ["31 Feb 2026", null, null],
      ["", null, null],
    ]
    for (const [written, day, time] of all)
      assert.deepEqual(readWhen(written, TODAY), { day, time }, written)
  })

  it("takes what was copied apart", () => {
    const seen = read({
      receipt: true,
      status: "Completed",
      amount: "₹1,000.00",
      currency: "INR",
      to: "Dr Asha Clinic",
      toId: "asha@okbank",
      when: "20 Jun 2026, 6:20 pm",
      method: "Google Pay",
      upiId: "6171 1234 5678",
      googleId: "CICAgIDexampleQ",
      note: "",
      about: "A receipt",
    })
    assert.deepEqual(seen, {
      by: "Gemini",
      about: "A receipt",
      receipt: {
        status: "done",
        amount: 100000,
        currency: "INR",
        paidTo: "Dr Asha Clinic (asha@okbank)",
        day: "2026-06-20",
        time: "18:20",
        method: "Google Pay",
        txn: "617112345678",
        google: "CICAgIDexampleQ",
        note: "",
      },
    })
  })

  it("knows what didn't go through", () => {
    const status = (written: string) =>
      read({ receipt: true, status: written, amount: "5" })?.receipt?.status
    assert.equal(status("Payment successful"), "done")
    assert.equal(status("Unsuccessful"), "failed")
    assert.equal(status("Payment Failed"), "failed")
    assert.equal(status("Processing"), "pending")
    assert.equal(status(""), "unclear")
  })

  it("leaves out what can't be true", () => {
    const receipt = read({
      receipt: true,
      amount: "n/a",
      when: "20 Jun 2027",
      upiId: "not shown here",
      googleId: "<script>",
      currency: "rupees",
    })?.receipt
    assert.equal(receipt?.amount, null)
    assert.equal(receipt?.day, null)
    assert.equal(receipt?.txn, "")
    assert.equal(receipt?.google, "")
    assert.equal(receipt?.currency, null)
    assert.ok(isOddUpi("61711234567"))
    assert.ok(!isOddUpi("617112345678"))
  })

  it("tells other pictures apart", () => {
    assert.deepEqual(read({ receipt: false, about: "A cat" }), {
      by: "Gemini",
      about: "A cat",
      receipt: null,
    })
    assert.equal(read("I can't see that"), null)
  })
})
