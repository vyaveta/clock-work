import type { PayeeKind } from "./options"

/**
 * Days are "2026-06-20", months "2026-06" and times "18:20", as the person's own clock showed them. Amounts are whole
 * numbers of the currency's smallest unit (paise, cents), so adding them up is always exact.
 */

/** What a month costs from a month on, until the next one. */
export type Rate = { from: string; amount: number }

export type PayeeDraft = {
  name: string
  kind: PayeeKind
  /** For "total": what has to be paid in all. */
  total: number | null
  /** For "monthly", the oldest first. */
  rates: Rate[]
  /** For "monthly": the day of the month it should be paid by. Null: the last. */
  dueDay: number | null
  /** For "monthly": the first month that has to be paid. Null: the month of the first payment. */
  start: string | null
  /** For "monthly": the last month, like when someone moved out. */
  until: string | null
  note: string
}

export type Payee = PayeeDraft & {
  id: string
  createdAt: string
  updatedAt: string
}

/** Who wrote a payment down: the person in the form, Pika from the chat, or another app through the API. */
export type Source = "you" | "pika" | "api"

export type PaymentDraft = {
  payee: string
  amount: number
  day: string
  time: string | null
  /** The month it was paid for, when the person said so. Null: it counts for the oldest month that is still open. */
  month: string | null
  method: string
  /** The UPI transaction ID, or the bank's reference. */
  txn: string
  /** Google Pay's own "Google transaction ID". */
  google: string
  /** The name or UPI ID that the receipt says was paid. */
  paidTo: string
  note: string
}

export type Payment = PaymentDraft & {
  id: string
  source: Source
  /** The name of the other app, for "api". */
  app: string
  /** The kept screenshot. */
  file: string | null
  createdAt: string
  updatedAt: string
}

export type Ledger = { payees: Payee[]; payments: Payment[] }

/* The chat */

export type Chat = { id: string; title: string; updatedAt: string }

/** What was read from a screenshot of a payment. */
export type Receipt = {
  /** Whether the app that made it says the money went out. */
  status: "done" | "pending" | "failed" | "unclear"
  amount: number | null
  /** An ISO code. Null: the screenshot doesn't show one. */
  currency: string | null
  paidTo: string
  day: string | null
  time: string | null
  method: string
  txn: string
  google: string
  note: string
}

/** What a picture turned out to be. */
export type Seen = {
  /** Who read it, like "Gemini". */
  by: string
  /** In a sentence, for a picture that isn't a receipt too. */
  about: string
  receipt: Receipt | null
}

export type Voice = {
  file: string
  seconds: number
  /** How loud it was from start to end, 0 to 100, for the little waves. */
  wave: number[]
}

/** Something Pika would do, which waits for one press. */
export type Change =
  | { do: "pay"; payment: PaymentDraft; file: string | null }
  /** A new one on the list, with the payment it came up for. */
  | {
      do: "add"
      payee: PayeeDraft
      payment: Omit<PaymentDraft, "payee"> | null
      file: string | null
    }
  | { do: "change"; payee: string; draft: PayeeDraft }
  | { do: "fix"; payment: string; draft: PaymentDraft }
  | { do: "remove"; payment: string }

export type Card =
  /** Pika wrote it down by itself. */
  | { kind: "saved"; payment: string }
  | {
      kind: "offer"
      id: string
      label: string
      /** Why Pika asks first, when it isn't plain from the change itself. */
      why: string
      change: Change
      state: "open" | "taken" | "declined"
      /** What came of it: the payment or payee that was made. */
      made?: { payee: string; payment: string | null }
    }
  | { kind: "payee"; payee: string }

export type Message = {
  id: number
  who: "you" | "pika"
  text: string
  at: string
  /** The AI that answered. */
  by?: string
  /** Something that changed on the way, like another AI taking over. */
  note?: string
  image?: { file: string; seen: Seen | null }
  voice?: Voice
  cards?: Card[]
}
