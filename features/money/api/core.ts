import "server-only"
import { randomUUID } from "node:crypto"
import type z from "zod"
import type { Database } from "@/features/databases/server/postgres"
import { addDays, isDay } from "@/features/learning/lib/dates"
import { digitsOf, toMajor, toMinor } from "../lib/amount"
import { monthOf, rateIn, withRate } from "../lib/months"
import { payeeShape, paymentShape } from "../lib/shapes"
import { summarize } from "../lib/summary"
import { LIMITS } from "../options"
import * as library from "../server/library"
import type { Payee, PayeeDraft, PaymentDraft } from "../types"
import {
  PAGE_SIZE,
  type EndpointId,
  type payeeBody,
  type payeeChange,
  type paymentBody,
  type paymentChange,
  type paymentQuery,
} from "./endpoints"

/** What the API does, with an open database. The route around it checks the key and the shape of the request. */

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string
  ) {
    super(message)
    this.name = "ApiError"
  }
}
const wrong = (message: string) => new ApiError(400, "invalid_request", message)
const missing = (what: string) =>
  new ApiError(404, "not_found", `There is no such ${what}.`)

export type Context = {
  owner: string
  currency: string
  /** The day it is for the owner. */
  today: string
  key: { id: string; name: string; canWrite: boolean }
}
export type Asked = { id: string; query: unknown; body: unknown }

/** An amount in the currency's main unit, as the API has them, in its smallest. */
function minorOf(major: number, currency: string) {
  const minor = toMinor(major, currency)
  const exact = Math.abs(toMajor(minor, currency) - major) < 1e-9
  if (!exact || minor <= 0 || minor > LIMITS.amount)
    throw wrong(
      `amount: ${currency} has ${digitsOf(currency) || "no"} digits after the point, and ${major} doesn't fit.`
    )
  return minor
}

/** The rules of the app itself, which a form and Pika keep to as well. */
function checked<S extends z.ZodType>(shape: S, value: unknown): z.output<S> {
  const parsed = shape.safeParse(value)
  if (parsed.success) return parsed.data
  throw wrong(parsed.error.issues[0]?.message ?? "Check the request.")
}

export async function answer(
  database: Database,
  { owner, currency, today, key }: Context,
  endpoint: EndpointId,
  asked: Asked
): Promise<{ status?: number; body: unknown }> {
  const payeeOut = (
    payee: Payee,
    payments: Parameters<typeof summarize>[1]
  ) => {
    const { paid, left, overdue } = summarize(payee, payments, today)
    const major = (minor: number) => toMajor(minor, currency)
    return {
      id: payee.id,
      name: payee.name,
      type: payee.kind,
      total: payee.total === null ? null : major(payee.total),
      monthly_amount:
        payee.kind === "monthly" ? major(rateIn(payee, monthOf(today))) : null,
      due_day: payee.dueDay,
      start_month: payee.start,
      end_month: payee.until,
      note: payee.note,
      paid: major(paid),
      left: payee.kind === "total" ? major(left) : null,
      overdue_months: overdue.map(({ month }) => month),
      created_at: payee.createdAt,
      updated_at: payee.updatedAt,
    }
  }
  const paymentOut = (payment: library.ApiPayment) => ({
    id: payment.id,
    payee_id: payment.payee,
    amount: toMajor(payment.amount, currency),
    currency,
    date: payment.day,
    time: payment.time,
    month: payment.month,
    method: payment.method,
    upi_transaction_id: payment.txn || null,
    google_transaction_id: payment.google || null,
    paid_to: payment.paidTo,
    note: payment.note,
    source: payment.source,
    external_id: payment.externalId,
    deleted: payment.deleted,
    created_at: payment.createdAt,
    updated_at: payment.updatedAt,
  })
  const onePayment = async (id: string) => {
    const found = await library.findForApi(database, owner, { id })
    if (!found) throw missing("payment")
    return found
  }
  const onePayee = async (id: string) => {
    const { payees, payments } = await library.readLedger(database, owner)
    const payee = payees.find((one) => one.id === id)
    if (!payee) throw missing("payee")
    return payeeOut(payee, payments)
  }
  const nameIsFree = async (name: string, but?: string) => {
    const other = await library.findPayee(database, owner, { name })
    if (other && other.id !== but)
      throw new ApiError(
        409,
        "conflict",
        `“${other.name}” is on the list already, with the id ${other.id}.`
      )
  }
  /** The latest day anywhere on earth, as the other app may be ahead of the owner. */
  const paidBy = (day: string) => {
    if (day > addDays(today, 1)) throw wrong("date: that day is still to come.")
    return day
  }

  switch (endpoint) {
    case "me":
      return {
        body: {
          key: { name: key.name, can_write: key.canWrite },
          currency,
          today,
        },
      }

    case "payees": {
      const { payees, payments } = await library.readLedger(database, owner)
      return {
        body: { data: payees.map((payee) => payeeOut(payee, payments)) },
      }
    }

    case "payee":
      return { body: { data: await onePayee(asked.id) } }

    case "add-payee": {
      const body = asked.body as z.infer<typeof payeeBody>
      await nameIsFree(body.name)
      const draft: PayeeDraft = checked(payeeShape, {
        name: body.name,
        kind: body.type,
        total: body.total ? minorOf(body.total, currency) : null,
        rates: body.monthly_amount
          ? [
              {
                from: body.start_month ?? monthOf(today),
                amount: minorOf(body.monthly_amount, currency),
              },
            ]
          : [],
        dueDay: body.due_day ?? null,
        start: body.start_month ?? null,
        until: body.end_month ?? null,
        note: body.note ?? "",
      })
      const made = await library.insertPayee(
        database,
        owner,
        randomUUID(),
        draft
      )
      if (!made)
        throw new ApiError(
          409,
          "conflict",
          `The list is full: it holds ${LIMITS.payees}.`
        )
      return { status: 201, body: { data: payeeOut(made, []) } }
    }

    case "change-payee": {
      const body = asked.body as z.infer<typeof payeeChange>
      const before = await library.findPayee(database, owner, { id: asked.id })
      if (!before) throw missing("payee")
      if (body.name) await nameIsFree(body.name, before.id)
      const { total, monthly_amount: monthly } = body
      const draft: PayeeDraft = checked(payeeShape, {
        name: body.name ?? before.name,
        kind: before.kind,
        total: total ? minorOf(total, currency) : before.total,
        rates: monthly
          ? withRate(
              before.rates,
              body.from_month ?? monthOf(today),
              minorOf(monthly, currency)
            )
          : before.rates,
        dueDay: body.due_day === undefined ? before.dueDay : body.due_day,
        start: body.start_month === undefined ? before.start : body.start_month,
        until: body.end_month === undefined ? before.until : body.end_month,
        note: body.note ?? before.note,
      })
      if (!(await library.updatePayee(database, owner, before.id, draft)))
        throw missing("payee")
      return { body: { data: await onePayee(before.id) } }
    }

    case "payments": {
      const query = asked.query as z.infer<typeof paymentQuery>
      const { limit = PAGE_SIZE.usual, cursor } = query
      const cut = cursor?.indexOf("_") ?? -1
      const after = cursor
        ? { at: cursor.slice(0, cut), id: cursor.slice(cut + 1) }
        : undefined
      if (
        after &&
        (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}$/.test(after.at) ||
          !isDay(after.at.slice(0, 10)) ||
          isNaN(Date.parse(`${after.at.slice(0, 23)}Z`)))
      )
        throw wrong("cursor: send next_cursor as it was.")
      // One more than asked for shows whether there is more.
      const rows = await library.listPayments(database, owner, {
        payee: query.payee_id,
        from: query.from,
        to: query.to,
        since: query.updated_since,
        after,
        limit: limit + 1,
        deleted: query.include_deleted === "true",
      })
      const data = rows.slice(0, limit)
      return {
        body: {
          data: data.map(paymentOut),
          // With nothing new it stays where it was.
          next_cursor: data.at(-1)?.cursor ?? cursor ?? null,
          has_more: rows.length > limit,
        },
      }
    }

    case "payment":
      return { body: { data: paymentOut(await onePayment(asked.id)) } }

    case "add-payment": {
      const body = asked.body as z.infer<typeof paymentBody>
      if (!body.payee_id === !body.payee_name)
        throw wrong("Send payee_id or payee_name, one of the two.")
      const again = async () =>
        body.external_id
          ? library.findForApi(database, owner, {
              appKey: key.id,
              externalId: body.external_id,
            })
          : null
      const there = await again()
      if (there) return { body: { data: paymentOut(there), created: false } }

      const fields: Omit<PaymentDraft, "payee"> = {
        amount: minorOf(body.amount, currency),
        day: paidBy(body.date),
        time: body.time ?? null,
        month: body.month ?? null,
        method: body.method ?? "",
        txn: body.upi_transaction_id ?? "",
        google: body.google_transaction_id ?? "",
        paidTo: body.paid_to ?? "",
        note: body.note ?? "",
      }
      /** Pika or the owner was faster. It is the same transfer, so it is the same payment. */
      const sameTransfer = async () => {
        const same = await library.findByReference(database, owner, fields)
        if (!same) return null
        if (body.external_id)
          await library.adoptPayment(database, owner, same.id, {
            appKey: key.id,
            externalId: body.external_id,
          })
        return {
          body: {
            data: paymentOut(await onePayment(same.id)),
            created: false,
          },
        }
      }
      const same = await sameTransfer()
      if (same) return same

      try {
        const id = await database.together(async () => {
          const payee = body.payee_id
            ? await library.findPayee(database, owner, { id: body.payee_id })
            : ((await library.findPayee(database, owner, {
                name: body.payee_name!,
              })) ??
              (await library.insertPayee(database, owner, randomUUID(), {
                name: body.payee_name!,
                kind: "open",
                total: null,
                rates: [],
                dueDay: null,
                start: null,
                until: null,
                note: "",
              })))
          if (!payee) throw missing("payee")
          const draft = checked(paymentShape, { ...fields, payee: payee.id })
          const made = await library.insertPayment(
            database,
            owner,
            randomUUID(),
            draft,
            {
              source: "api",
              app: key.name,
              appKey: key.id,
              externalId: body.external_id,
            }
          )
          if (!made) throw missing("payee")
          return made.id
        })
        return {
          status: 201,
          body: { data: paymentOut(await onePayment(id)), created: true },
        }
      } catch (error) {
        if (!library.isTaken(error)) throw error
        // Two requests at the same moment: the other one was first.
        const first = await again()
        if (first) return { body: { data: paymentOut(first), created: false } }
        const other = await sameTransfer()
        if (other) return other
        throw error
      }
    }

    case "change-payment": {
      const body = asked.body as z.infer<typeof paymentChange>
      const before = await onePayment(asked.id)
      if (before.deleted) throw missing("payment")
      const given = <T>(value: T | undefined, old: T) =>
        value === undefined ? old : value
      const draft = checked(paymentShape, {
        payee: body.payee_id ?? before.payee,
        amount:
          body.amount === undefined
            ? before.amount
            : minorOf(body.amount, currency),
        day: body.date === undefined ? before.day : paidBy(body.date),
        time: given(body.time, before.time),
        month: given(body.month, before.month),
        method: body.method ?? before.method,
        txn: given(body.upi_transaction_id, before.txn) ?? "",
        google: given(body.google_transaction_id, before.google) ?? "",
        paidTo: body.paid_to ?? before.paidTo,
        note: body.note ?? before.note,
      })
      try {
        if (!(await library.updatePayment(database, owner, before.id, draft)))
          throw missing("payee")
      } catch (error) {
        if (!library.isTaken(error)) throw error
        throw new ApiError(
          409,
          "conflict",
          "Another payment has this transaction ID."
        )
      }
      return { body: { data: paymentOut(await onePayment(before.id)) } }
    }

    case "delete-payment": {
      const before = await onePayment(asked.id)
      // Deleting twice is fine: it is gone either way.
      if (!before.deleted)
        await library.removePayment(database, owner, before.id)
      return { body: { data: paymentOut(await onePayment(before.id)) } }
    }
  }
}
