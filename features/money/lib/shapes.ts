/** What may be saved. The forms, Pika's suggestions and the API for other apps are all checked with these. Pure. */
import z from "zod"
import { isDay } from "@/features/learning/lib/dates"
import { COMMON_CURRENCIES, KIND_IDS, LIMITS } from "../options"
import { isMonth } from "./months"

const line = (most: number) =>
  z
    .string()
    .max(most, `That is longer than ${most} characters.`)
    .transform((value) => value.replace(/\s+/g, " ").trim())

export const dayShape = z
  .string()
  .refine(
    (day) => isDay(day) && day >= "1990-01-01",
    "Write the day like 2026-06-20."
  )
export const timeShape = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Write the time like 18:20.")
export const monthShape = z
  .string()
  .refine(isMonth, "Write the month like 2026-06.")
export const amountShape = z
  .int("Check the amount.")
  .positive("The amount has to be more than nothing.")
  .max(LIMITS.amount, "That amount is too large.")

export const idShape = z.string().min(1).max(60)

export const currencyShape = z
  .string()
  .regex(/^[A-Z]{3}$/)
  .refine(
    (code) =>
      COMMON_CURRENCIES.includes(code) ||
      Intl.supportedValuesOf("currency").includes(code),
    "That is not a currency."
  )

export const payeeShape = z
  .object({
    name: line(LIMITS.name).pipe(z.string().min(1, "Give it a name.")),
    kind: z.enum(KIND_IDS),
    total: amountShape.nullable(),
    rates: z
      .array(z.object({ from: monthShape, amount: amountShape }))
      .max(LIMITS.rates),
    dueDay: z.int().min(1).max(31).nullable(),
    start: monthShape.nullable(),
    until: monthShape.nullable(),
    note: z.string().trim().max(LIMITS.note),
  })
  .refine(({ kind, total }) => kind !== "total" || total !== null, {
    message: "Say how much it is in all.",
    path: ["total"],
  })
  .refine(({ kind, rates }) => kind !== "monthly" || rates.length > 0, {
    message: "Say how much it is a month.",
    path: ["rates"],
  })
  .refine(({ start, until }) => !start || !until || start <= until, {
    message: "The last month is before the first.",
    path: ["until"],
  })
  // What belongs to another kind is not kept.
  .transform((draft) => ({
    ...draft,
    total: draft.kind === "total" ? draft.total : null,
    ...(draft.kind === "monthly"
      ? {
          rates: [...draft.rates].sort((a, b) => a.from.localeCompare(b.from)),
        }
      : { rates: [], dueDay: null, start: null, until: null }),
  }))

export const paymentShape = z.object({
  payee: idShape,
  amount: amountShape,
  day: dayShape,
  time: timeShape.nullable(),
  month: monthShape.nullable(),
  method: line(40),
  txn: line(LIMITS.reference),
  google: line(LIMITS.reference),
  paidTo: line(LIMITS.paidTo),
  note: z.string().trim().max(LIMITS.note),
})

export const receiptShape = z.object({
  status: z.enum(["done", "pending", "failed", "unclear"]),
  amount: amountShape.nullable(),
  currency: z.string().max(3).nullable(),
  paidTo: z.string().max(LIMITS.paidTo),
  day: dayShape.nullable(),
  time: timeShape.nullable(),
  method: z.string().max(40),
  txn: z.string().max(LIMITS.reference),
  google: z.string().max(LIMITS.reference),
  note: z.string().max(200),
})

export const changeShape = z.discriminatedUnion("do", [
  z.object({
    do: z.literal("pay"),
    payment: paymentShape,
    file: idShape.nullable(),
  }),
  z.object({
    do: z.literal("add"),
    payee: payeeShape,
    payment: paymentShape.omit({ payee: true }).nullable(),
    file: idShape.nullable(),
  }),
  z.object({ do: z.literal("change"), payee: idShape, draft: payeeShape }),
  z.object({ do: z.literal("fix"), payment: idShape, draft: paymentShape }),
  z.object({ do: z.literal("remove"), payment: idShape }),
])

const cardShape = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("saved"), payment: idShape }),
  z.object({ kind: z.literal("payee"), payee: idShape }),
  z.object({
    kind: z.literal("offer"),
    id: z.string().max(10),
    label: z.string().max(300),
    why: z.string().max(300),
    change: changeShape,
    state: z.enum(["open", "taken", "declined"]),
    made: z.object({ payee: idShape, payment: idShape.nullable() }).optional(),
  }),
])

/** What is kept with a message. A part that can't be read any more is left out, and the words stay. */
export const extraShape = z.object({
  by: z.string().max(60).optional().catch(undefined),
  note: z.string().max(300).optional().catch(undefined),
  image: z
    .object({
      file: idShape,
      seen: z
        .object({
          by: z.string().max(60),
          about: z.string().max(300),
          receipt: receiptShape.nullable(),
        })
        .nullable(),
    })
    .optional()
    .catch(undefined),
  voice: z
    .object({
      file: idShape,
      seconds: z.number().min(0).max(600),
      wave: z.array(z.number().min(0).max(100)).max(100),
    })
    .optional()
    .catch(undefined),
  cards: z.array(cardShape).max(12).optional().catch(undefined),
})
export type Extra = z.infer<typeof extraShape>
export type OfferCard = Extract<
  NonNullable<Extra["cards"]>[number],
  { kind: "offer" }
>
