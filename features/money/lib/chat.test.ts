import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { Ledger, Message, Payee, Payment, Receipt, Seen } from "../types"
import {
  chatMessage,
  chatPrompt,
  readTurn,
  receiverOf,
  tellOf,
  titleOf,
} from "./chat"

const TODAY = "2026-06-21"
const payee = (id: string, name: string, more: Partial<Payee>): Payee => ({
  id,
  name,
  kind: "open",
  total: null,
  rates: [],
  dueDay: null,
  start: null,
  until: null,
  note: "",
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
  ...more,
})
const payment = (id: string, of: string, more: Partial<Payment>): Payment => ({
  id,
  payee: of,
  amount: 50000,
  day: "2026-05-10",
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
const LEDGER: Ledger = {
  payees: [
    payee("d", "Dentist", { kind: "total", total: 2200000 }),
    payee("r", "House rent", {
      kind: "monthly",
      rates: [{ from: "2026-04", amount: 1200000 }],
      start: "2026-04",
      dueDay: 5,
    }),
  ],
  payments: [
    payment("a", "d", { paidTo: "Dr Asha (asha@okbank)", txn: "111122223333" }),
    payment("b", "r", { amount: 1200000, day: "2026-04-20" }),
  ],
}
const receipt = (more: Partial<Receipt> = {}): Seen => ({
  by: "Gemini",
  about: "A receipt",
  receipt: {
    status: "done",
    amount: 100000,
    currency: "INR",
    paidTo: "Dr Asha (asha@okbank)",
    day: "2026-06-20",
    time: "18:20",
    method: "Google Pay",
    txn: "617112345678",
    google: "CICAgExample",
    note: "",
    ...more,
  },
})

function turn(
  said: string,
  answer: object | string,
  {
    seen = null,
    before = [],
    ledger = LEDGER,
  }: { seen?: Seen | null; before?: Message[]; ledger?: Ledger } = {}
) {
  const picture = seen && { file: "f", seen }
  return readTurn(
    typeof answer === "string" ? answer : JSON.stringify(answer),
    {
      ledger,
      told: tellOf(ledger, before, said, picture),
      said,
      before,
      picture,
      today: TODAY,
      currency: "INR",
    }
  )
}

describe("what Pika does with an answer", () => {
  it("saves a payment that was said", () => {
    const { steps } = turn("Paid the dentist 500 today", {
      say: "Got it.",
      do: [{ do: "pay", to: 1, amount: 500, day: TODAY }],
    })!
    assert.equal(steps[0].kind, "save")
    assert.equal(steps[0].kind === "save" && steps[0].change.payment.payee, "d")
    assert.equal(
      steps[0].kind === "save" && steps[0].change.payment.amount,
      50000
    )
  })

  it("asks first when the amount was never said", () => {
    const { steps } = turn("Paid the dentist today", {
      say: "Got it.",
      do: [{ do: "pay", to: 1, amount: 700 }],
    })!
    assert.equal(steps[0].kind, "offer")
  })

  it("takes the amount, the day and the IDs from the receipt and not from the AI", () => {
    const { steps } = turn(
      "this is the screenshot for the dentist",
      {
        say: "Thanks!",
        do: [
          {
            do: "pay",
            to: "Dentist",
            amount: 10000,
            day: "2026-06-01",
            receipt: "r1",
          },
        ],
      },
      { seen: receipt() }
    )!
    const [step] = steps
    assert.ok(step.kind === "save")
    assert.deepEqual(step.change, {
      do: "pay",
      file: "f",
      payment: {
        payee: "d",
        amount: 100000,
        day: "2026-06-20",
        time: "18:20",
        month: null,
        method: "Google Pay",
        txn: "617112345678",
        google: "CICAgExample",
        paidTo: "Dr Asha (asha@okbank)",
        note: "",
      },
    })
  })

  it("knows a receiver from before, without a word", () => {
    assert.equal(receiverOf(receipt().receipt!, LEDGER)?.id, "d")
    const { steps } = turn(
      "",
      { say: "Is this the dentist?", do: [{ do: "pay", to: null }] },
      { seen: receipt() }
    )!
    assert.ok(steps[0].kind === "save")
  })

  it("doesn't save what failed, is pending or has another currency", () => {
    const answer = {
      say: "Got it.",
      do: [{ do: "pay", to: 1, amount: 1000, receipt: "r1" }],
    }
    for (const status of ["failed", "pending", "unclear"] as const)
      assert.equal(
        turn("for the dentist", answer, { seen: receipt({ status }) })!.steps[0]
          .kind,
        "offer"
      )
    const dollars = turn("for the dentist", answer, {
      seen: receipt({ currency: "USD" }),
    })!
    assert.equal(dollars.steps.length, 0)
    assert.match(dollars.say, /USD/)
  })

  it("never saves the same transfer twice", () => {
    const again = turn(
      "dentist",
      { say: "Got it.", do: [{ do: "pay", to: 1, receipt: "r1" }] },
      { seen: receipt({ txn: "111122223333" }) }
    )!
    assert.match(again.say, /already/)
    assert.deepEqual(again.steps, [{ kind: "payee", payee: "d" }])
    // The same amount on the same day could be a second visit, so it is asked.
    const twin = turn("500 for the dentist on 10 May", {
      say: "Got it.",
      do: [{ do: "pay", to: 1, amount: 500, day: "2026-05-10" }],
    })!
    assert.equal(twin.steps[0].kind, "offer")
  })

  it("makes someone new only after a press", () => {
    const { steps } = turn("I paid the electricity 1,200", {
      say: "A new one!",
      do: [
        { do: "add", name: "Electricity", kind: "monthly", amount: 1200 },
        { do: "pay", to: "Electricity", amount: 1200 },
      ],
    })!
    assert.equal(steps.length, 1)
    const [step] = steps
    assert.ok(step.kind === "offer" && step.change.do === "add")
    assert.equal(step.change.payee.kind, "monthly")
    assert.equal(step.change.payment?.amount, 120000)
  })

  it("doesn't lose a receipt that the AI passed over", () => {
    const known = turn("", { say: "Nice!", do: [] }, { seen: receipt() })!
    assert.ok(
      known.steps[0].kind === "offer" && known.steps[0].change.do === "pay"
    )
    const unknown = turn(
      "",
      { say: "Who is it for?", do: [] },
      { seen: receipt({ paidTo: "Ravi (ravi@ybl)" }) }
    )!
    assert.ok(
      unknown.steps[0].kind === "offer" && unknown.steps[0].change.do === "add"
    )
    assert.match(unknown.steps[0].label, /“Ravi”/)
  })

  it("finds the receipt of a message before", () => {
    const before: Message[] = [
      {
        id: 1,
        who: "you",
        text: "",
        at: "",
        image: { file: "old", seen: receipt({ paidTo: "Ravi" }) },
      },
      { id: 2, who: "pika", text: "Who is it for?", at: "" },
    ]
    const { steps } = turn(
      "the dentist",
      { say: "Got it.", do: [{ do: "pay", to: 1, receipt: "r1" }] },
      { before }
    )!
    assert.ok(steps[0].kind === "save" && steps[0].change.file === "old")
  })

  it("splits one transfer without using its ID twice", () => {
    const { steps } = turn(
      "600 of it was the dentist and 400 the rent",
      {
        say: "Got it.",
        do: [
          { do: "pay", to: "Dentist", amount: 600, receipt: "r1" },
          { do: "pay", to: "House rent", amount: 400, receipt: "r1" },
        ],
      },
      { seen: receipt() }
    )!
    const payments = steps.map(
      (step) => step.kind === "save" && step.change.payment
    )
    assert.deepEqual(
      payments.map((one) => one && [one.amount, one.txn]),
      [
        [60000, "617112345678"],
        [40000, ""],
      ]
    )
  })

  it("changes and deletes only with a press", () => {
    const { steps } = turn("dentist house rent", {
      say: "Sure.",
      do: [
        { do: "change", to: "House rent", amount: 13000, from: "2026-07" },
        { do: "fix", payment: "p1", for: "2026-05" },
        { do: "remove", payment: "p2" },
        { do: "remove", payment: "p99" },
        { do: "dance" },
      ],
    })!
    assert.deepEqual(
      steps.map((step) => step.kind),
      ["offer", "offer", "offer"]
    )
    assert.match(
      steps[0].kind === "offer" ? steps[0].label : "",
      /₹13,000 a month from July 2026/
    )
  })

  it("reads answers that aren't tidy", () => {
    assert.equal(turn("hi", "Hello there!")!.say, "Hello there!")
    assert.equal(
      turn("hi", '```json\n{"say":"Hi!\nHow are you?","do":[]}\n```')!.say,
      "Hi! How are you?"
    )
    assert.equal(turn("hi", '{"say":"Hi!","do":[{"do":"pa')!.say, "Hi!")
    assert.equal(turn("hi", "{}"), null)
  })
})

describe("what the AI is told", () => {
  it("gets the sums, the open months and the receipt", () => {
    const seen = receipt()
    const picture = { file: "f", seen }
    const message = chatMessage("for the dentist", {
      ledger: LEDGER,
      told: tellOf(LEDGER, [], "for the dentist", picture),
      before: [],
      picture,
      today: TODAY,
      currency: "INR",
    })
    assert.match(message, /₹22,000 in all, ₹500 paid, ₹21,500 left/)
    assert.match(message, /2026-04 paid \(last on 2026-04-20\)/)
    assert.match(message, /2026-05 NOT PAID/)
    assert.match(message, /screenshot r1: ₹1,000, to Dr Asha/)
    assert.match(message, /paid before for "Dentist"/)
    // The IDs are filled in by the app, so an AI can't get a digit wrong.
    assert.doesNotMatch(message, /617112345678/)
  })

  it("stays small enough for a free plan", () => {
    const ledger = {
      payees: Array.from({ length: 200 }, (_, at) =>
        payee(`x${at}`, `Somebody number ${at}`, {
          kind: "monthly",
          rates: [{ from: "2020-01", amount: 100 }],
          start: "2020-01",
        })
      ),
      payments: Array.from({ length: 2000 }, (_, at) =>
        payment(`y${at}`, `x${at % 200}`, {
          method: "Google Pay",
          txn: "617112345678",
          google: "CICAgIDexampleQ",
        })
      ),
    }
    const all =
      chatPrompt({ today: TODAY, time: "10:00", currency: "INR" }) +
      chatMessage("hi", {
        ledger,
        told: tellOf(ledger, [], "hi", null),
        before: [],
        picture: null,
        today: TODAY,
        currency: "INR",
      })
    assert.ok(all.length < 16_000, String(all.length))
  })

  it("names a chat after its first words", () => {
    assert.equal(titleOf("  Paid  the rent ", false), "Paid the rent")
    assert.equal(titleOf("", true), "A screenshot")
  })
})
