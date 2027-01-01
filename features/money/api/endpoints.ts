/**
 * The API that other apps use, in one list. The server checks requests with it, and the page for admins, the guide to
 * share and the OpenAPI file are written from it: what is documented is what runs. Pure.
 */
import z from "zod"
import { isDay } from "@/features/learning/lib/dates"
import { isMonth } from "../lib/months"
import { KIND_IDS, LIMITS } from "../options"

export const API_PATH = "/api/v1/money"
export const PER_MINUTE = 60
export const PAGE_SIZE = { usual: 100, most: 200 }

const day = (about: string) =>
  z
    .string()
    .refine(isDay, "Write the date like 2026-06-20.")
    .meta({ description: about, format: "date" })
const month = (about: string) =>
  z
    .string()
    .refine(isMonth, "Write the month like 2026-06.")
    .meta({ description: about, pattern: "^\\d{4}-\\d{2}$" })
const time = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Write the time like 18:20.")
  .describe("24-hour time on the payer's clock, like 18:20")
const amount = (about: string) =>
  z.number().positive().max(10_000_000_000).describe(about)
const text = (most: number, about: string) =>
  z.string().trim().max(most).describe(about)
const stamp = z.string().describe("UTC, like 2026-06-20T12:50:00.000Z")

/* What the answers hold */

export const payeeAnswer = z
  .object({
    id: z.string(),
    name: z.string(),
    type: z
      .enum(KIND_IDS)
      .describe(
        "total: one amount that is paid off in parts. monthly: the same every month. open: no fixed amount"
      ),
    total: z.number().nullable().describe("For total: what has to be paid"),
    monthly_amount: z
      .number()
      .nullable()
      .describe("For monthly: what this month costs"),
    due_day: z.number().nullable().describe("For monthly: paid by this day"),
    start_month: z.string().nullable(),
    end_month: z.string().nullable(),
    note: z.string(),
    paid: z.number().describe("Everything that was paid so far"),
    left: z.number().nullable().describe("For total: what is missing"),
    overdue_months: z
      .array(z.string())
      .describe("For monthly: months past their day with something missing"),
    created_at: stamp,
    updated_at: stamp,
  })
  .meta({ id: "Payee" })

export const paymentAnswer = z
  .object({
    id: z.string(),
    payee_id: z.string(),
    amount: z.number().describe("In the currency's main unit: 1000.5"),
    currency: z.string(),
    date: z.string(),
    time: z.string().nullable(),
    month: z
      .string()
      .nullable()
      .describe(
        "The month it was paid for, when somebody said so. null: it counts for the oldest month that is still open"
      ),
    method: z.string(),
    upi_transaction_id: z.string().nullable(),
    google_transaction_id: z.string().nullable(),
    paid_to: z.string().describe("The name or UPI ID on the receipt"),
    note: z.string(),
    source: z
      .enum(["you", "pika", "api"])
      .describe("Typed in Clock Work, told to Pika, or sent through this API"),
    external_id: z.string().nullable().describe("Your app's own ID for it"),
    deleted: z.boolean(),
    created_at: stamp,
    updated_at: stamp,
  })
  .meta({ id: "Payment" })

/* What is sent */

export const payeeBody = z.strictObject({
  name: text(LIMITS.name, "Who or what is paid, like Dentist").min(1),
  type: z.enum(KIND_IDS).describe("total, monthly or open"),
  total: amount("For total: what has to be paid in all").nullish(),
  monthly_amount: amount("For monthly: what each month costs").nullish(),
  due_day: z
    .int()
    .min(1)
    .max(31)
    .nullish()
    .describe("For monthly: the day it should be paid by"),
  start_month: month("For monthly: the first month that is owed").nullish(),
  end_month: month("For monthly: the last month").nullish(),
  note: text(LIMITS.note, "Anything else").optional(),
})
export const payeeChange = payeeBody
  .omit({ type: true })
  .partial()
  .extend({
    from_month: month(
      "With monthly_amount: the month the new amount starts. Older months keep the old one"
    ).optional(),
  })

const paymentFields = {
  amount: amount("In the currency's main unit: 1000 or 99.5"),
  date: day("The day it was paid, on the payer's calendar"),
  time: time.nullish(),
  month: month("The month it was paid for, like 2026-06").nullish(),
  method: text(40, "Google Pay, Cash, …").optional(),
  upi_transaction_id: text(
    LIMITS.reference,
    "UPI transaction ID, UTR or bank reference"
  ).nullish(),
  google_transaction_id: text(
    LIMITS.reference,
    "Google Pay's own transaction ID"
  ).nullish(),
  paid_to: text(LIMITS.paidTo, "The name or UPI ID on the receipt").optional(),
  note: text(LIMITS.note, "Anything else").optional(),
}
export const paymentBody = z.strictObject({
  external_id: text(
    LIMITS.reference,
    "Your app's own ID for it. Sending the same one again changes nothing, so a retry is safe"
  )
    .min(1)
    .optional(),
  payee_id: z.string().max(60).optional().describe("Who it was for"),
  payee_name: text(
    LIMITS.name,
    "Instead of payee_id. Someone with this name is used, or added as open when there is nobody"
  )
    .min(1)
    .optional(),
  ...paymentFields,
})
export const paymentChange = z
  .strictObject({
    payee_id: z.string().max(60).describe("Who it was for"),
    ...paymentFields,
  })
  .partial()

const whole = (least: number, most: number) =>
  z
    .string()
    .regex(/^\d+$/, "Write a whole number.")
    .transform(Number)
    .pipe(z.int().min(least).max(most))

export const paymentQuery = z.strictObject({
  payee_id: z.string().max(60).optional().describe("Only for this payee"),
  from: day("Paid on this day or later").optional(),
  to: day("Paid on this day or earlier").optional(),
  updated_since: z
    .string()
    .refine(
      (value) => /^\d{4}-\d\d-\d\dT/.test(value) && !isNaN(Date.parse(value)),
      "Write the time like 2026-06-20T12:50:00Z."
    )
    .optional()
    .describe(
      "Added, changed or deleted since then, like 2026-06-20T12:50:00Z"
    ),
  include_deleted: z
    .enum(["true", "false"])
    .optional()
    .describe("true: with deleted ones, so your app can delete them too"),
  limit: whole(1, PAGE_SIZE.most)
    .optional()
    .describe(
      `How many at once, up to ${PAGE_SIZE.most}. Usually ${PAGE_SIZE.usual}`
    ),
  cursor: z
    .string()
    .max(120)
    .optional()
    .describe("next_cursor of the answer before"),
})

export type EndpointId =
  | "me"
  | "payees"
  | "payee"
  | "add-payee"
  | "change-payee"
  | "payments"
  | "payment"
  | "add-payment"
  | "change-payment"
  | "delete-payment"

export type Endpoint = {
  id: EndpointId
  method: "GET" | "POST" | "PATCH" | "DELETE"
  /** After API_PATH. */
  path: string
  title: string
  about: string
  /** Needs a key that may write. */
  writes: boolean
  status: 200 | 201
  query?: z.ZodObject
  body?: z.ZodObject
  answer: z.ZodType
  example: { path?: string; body?: unknown; answer: unknown }
}

const DENTIST = {
  id: "5f0c1f9e-7b0e-4c39-9a51-1f7f4b8f2a10",
  name: "Dentist",
  type: "total",
  total: 22000,
  monthly_amount: null,
  due_day: null,
  start_month: null,
  end_month: null,
  note: "",
  paid: 1500,
  left: 20500,
  overdue_months: [],
  created_at: "2026-05-10T09:00:00.000Z",
  updated_at: "2026-05-10T09:00:00.000Z",
}
const VISIT = {
  id: "b1b7c7de-3a53-4a55-8d7e-0a4d1b6a9d55",
  payee_id: DENTIST.id,
  amount: 1000,
  currency: "INR",
  date: "2026-06-20",
  time: "18:20",
  month: null,
  method: "Google Pay",
  upi_transaction_id: "617112345678",
  google_transaction_id: "CICAgIDexampleQ",
  paid_to: "Dr Asha Clinic",
  note: "Second visit",
  source: "api",
  external_id: "nav-1042",
  deleted: false,
  created_at: "2026-06-20T12:51:00.000Z",
  updated_at: "2026-06-20T12:51:00.000Z",
}

export const ENDPOINTS: Endpoint[] = [
  {
    id: "me",
    method: "GET",
    path: "/me",
    title: "Check the key",
    about:
      "Says which key this is, what it may do, and the currency of every amount. Call it first.",
    writes: false,
    status: 200,
    answer: z.object({
      key: z.object({ name: z.string(), can_write: z.boolean() }),
      currency: z.string(),
      today: z.string().describe("The day it is for the owner"),
    }),
    example: {
      answer: {
        key: { name: "Navneet's app", can_write: true },
        currency: "INR",
        today: "2026-06-21",
      },
    },
  },
  {
    id: "payees",
    method: "GET",
    path: "/payees",
    title: "List who is paid",
    about:
      "Everyone on the list, with what was paid, what is left and which months are open.",
    writes: false,
    status: 200,
    answer: z.object({ data: z.array(payeeAnswer) }),
    example: { answer: { data: [DENTIST] } },
  },
  {
    id: "payee",
    method: "GET",
    path: "/payees/{id}",
    title: "Get one payee",
    about: "The same as in the list, for one.",
    writes: false,
    status: 200,
    answer: z.object({ data: payeeAnswer }),
    example: { path: `/payees/${DENTIST.id}`, answer: { data: DENTIST } },
  },
  {
    id: "add-payee",
    method: "POST",
    path: "/payees",
    title: "Add a payee",
    about: "Someone new to pay. A name that is on the list already is refused.",
    writes: true,
    status: 201,
    body: payeeBody,
    answer: z.object({ data: payeeAnswer }),
    example: {
      body: {
        name: "House rent",
        type: "monthly",
        monthly_amount: 12000,
        due_day: 5,
        start_month: "2026-04",
      },
      answer: {
        data: {
          ...DENTIST,
          id: "0e1e4a52-3b9c-4a43-8a3e-5d1a9ad2f0c7",
          name: "House rent",
          type: "monthly",
          total: null,
          monthly_amount: 12000,
          due_day: 5,
          start_month: "2026-04",
          paid: 0,
          left: null,
          overdue_months: ["2026-04", "2026-05", "2026-06"],
          created_at: "2026-06-21T08:00:00.000Z",
          updated_at: "2026-06-21T08:00:00.000Z",
        },
      },
    },
  },
  {
    id: "change-payee",
    method: "PATCH",
    path: "/payees/{id}",
    title: "Change a payee",
    about:
      "Send only what changes. A new monthly_amount counts from from_month on, or from this month.",
    writes: true,
    status: 200,
    body: payeeChange,
    answer: z.object({ data: payeeAnswer }),
    example: {
      path: `/payees/${DENTIST.id}`,
      body: { total: 25000 },
      answer: {
        data: {
          ...DENTIST,
          total: 25000,
          left: 23500,
          updated_at: "2026-06-21T08:05:00.000Z",
        },
      },
    },
  },
  {
    id: "payments",
    method: "GET",
    path: "/payments",
    title: "List payments",
    about:
      "In the order they were changed, the oldest change first. To stay in step, keep next_cursor and ask again with it: you only get what is new.",
    writes: false,
    status: 200,
    query: paymentQuery,
    answer: z.object({
      data: z.array(paymentAnswer),
      next_cursor: z
        .string()
        .nullable()
        .describe(
          "Where to go on. null only when the whole list is empty and no cursor was sent"
        ),
      has_more: z.boolean().describe("true: ask again at once, there is more"),
    }),
    example: {
      path: "/payments?include_deleted=true&limit=100",
      answer: {
        data: [VISIT],
        next_cursor: `2026-06-20T12:51:00.000000_${VISIT.id}`,
        has_more: false,
      },
    },
  },
  {
    id: "payment",
    method: "GET",
    path: "/payments/{id}",
    title: "Get one payment",
    about: "One payment, also when it was deleted in the last 30 days.",
    writes: false,
    status: 200,
    answer: z.object({ data: paymentAnswer }),
    example: { path: `/payments/${VISIT.id}`, answer: { data: VISIT } },
  },
  {
    id: "add-payment",
    method: "POST",
    path: "/payments",
    title: "Add a payment",
    about:
      "Call it whenever something is paid in your app. The same external_id, or a transaction ID that Pika or the owner saved already, gives back the payment that is there, with created: false and status 200.",
    writes: true,
    status: 201,
    body: paymentBody,
    answer: z.object({
      data: paymentAnswer,
      created: z.boolean().describe("false: it was there already"),
    }),
    example: {
      body: {
        external_id: "nav-1042",
        payee_name: "Dentist",
        amount: 1000,
        date: "2026-06-20",
        time: "18:20",
        method: "Google Pay",
        upi_transaction_id: "617112345678",
        google_transaction_id: "CICAgIDexampleQ",
        paid_to: "Dr Asha Clinic",
        note: "Second visit",
      },
      answer: { data: VISIT, created: true },
    },
  },
  {
    id: "change-payment",
    method: "PATCH",
    path: "/payments/{id}",
    title: "Change a payment",
    about: "Send only what changes. null empties a field that may be empty.",
    writes: true,
    status: 200,
    body: paymentChange,
    answer: z.object({ data: paymentAnswer }),
    example: {
      path: `/payments/${VISIT.id}`,
      body: { amount: 1200, note: "With the X-ray" },
      answer: {
        data: {
          ...VISIT,
          amount: 1200,
          note: "With the X-ray",
          updated_at: "2026-06-20T13:10:00.000Z",
        },
      },
    },
  },
  {
    id: "delete-payment",
    method: "DELETE",
    path: "/payments/{id}",
    title: "Delete a payment",
    about:
      "It stays in the list for 30 days with deleted: true, for apps that ask with include_deleted.",
    writes: true,
    status: 200,
    answer: z.object({ data: paymentAnswer }),
    example: {
      path: `/payments/${VISIT.id}`,
      answer: {
        data: {
          ...VISIT,
          deleted: true,
          updated_at: "2026-06-22T07:00:00.000Z",
        },
      },
    },
  },
]

/** Which endpoint a request is for. `found` without an endpoint: the path is right and the method isn't. */
export function endpointFor(method: string, path: string[]) {
  const fitting = ENDPOINTS.flatMap((endpoint) => {
    const parts = endpoint.path.split("/").slice(1)
    if (parts.length !== path.length) return []
    const fits = parts.every((part, at) => part === "{id}" || part === path[at])
    return fits ? [{ endpoint, id: parts[1] === "{id}" ? path[1] : "" }] : []
  })
  return {
    found: fitting.length > 0,
    match: fitting.find(({ endpoint }) => endpoint.method === method) ?? null,
    methods: fitting.map(({ endpoint }) => endpoint.method),
  }
}

/** What can go wrong, and what the other app should do about it. */
export const ERRORS: { status: number; code: string; about: string }[] = [
  {
    status: 400,
    code: "invalid_request",
    about: "Something in the request isn't right. The message says what.",
  },
  {
    status: 401,
    code: "unauthorized",
    about: "No key, a wrong one, or one that was revoked or ran out.",
  },
  {
    status: 403,
    code: "forbidden",
    about: "This key may only read, or its owner isn't an admin any more.",
  },
  {
    status: 404,
    code: "not_found",
    about: "There is no such address, payee or payment.",
  },
  {
    status: 405,
    code: "method_not_allowed",
    about: "The address is right, the method isn't.",
  },
  {
    status: 409,
    code: "conflict",
    about:
      "Another payment has this transaction ID, or another payee has this name.",
  },
  {
    status: 429,
    code: "rate_limited",
    about: `More than ${PER_MINUTE} requests in a minute. Wait as many seconds as Retry-After says.`,
  },
  {
    status: 503,
    code: "database_unavailable",
    about:
      "The owner's database didn't answer. A free one sleeps when nobody uses it: try again in a few seconds.",
  },
]
