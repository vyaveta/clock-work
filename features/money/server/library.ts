import "server-only"
import {
  PostgresError,
  type Database,
} from "@/features/databases/server/postgres"
import { extraShape, type Extra } from "../lib/shapes"
import { DELETED_KEPT_DAYS, LIMITS } from "../options"
import type {
  Chat,
  Ledger,
  Message,
  Payee,
  PayeeDraft,
  Payment,
  PaymentDraft,
  Source,
} from "../types"

/**
 * What is kept in the person's own database: who they pay, every payment, the screenshots and voice messages, and their
 * chats with Pika. The tables are in the schema "clock_work", beside those of the other pages. `owner` is the account:
 * two people can share a database without seeing each other's money.
 *
 * Every function takes an open connection. See documentation/MONEY.md for the tables.
 */

const PAYEES = "clock_work.money_payees"
const PAYMENTS = "clock_work.money_payments"
const FILES = "clock_work.money_files"
const CHATS = "clock_work.money_chats"
const MESSAGES = "clock_work.money_messages"

/** Makes the tables. */
export const prepare = ({ query, together }: Database) =>
  together(async () => {
    // Two pages can be opened at once.
    await query(`SELECT pg_advisory_xact_lock(hashtext('clock_work'))`)
    await query(`CREATE SCHEMA IF NOT EXISTS clock_work`)
    await query(
      `CREATE TABLE IF NOT EXISTS ${PAYEES} (
         id text PRIMARY KEY,
         owner text NOT NULL,
         name text NOT NULL,
         kind text NOT NULL,
         data jsonb NOT NULL,
         created_at timestamptz NOT NULL DEFAULT now(),
         updated_at timestamptz NOT NULL DEFAULT now(),
         deleted_at timestamptz
       )`
    )
    await query(
      `CREATE INDEX IF NOT EXISTS money_payees_owner ON ${PAYEES} (owner)`
    )
    await query(
      `CREATE TABLE IF NOT EXISTS ${PAYMENTS} (
         id text PRIMARY KEY,
         owner text NOT NULL,
         payee text NOT NULL REFERENCES ${PAYEES} (id) ON DELETE CASCADE,
         amount bigint NOT NULL CHECK (amount > 0),
         day date NOT NULL,
         time text,
         month text,
         method text NOT NULL DEFAULT '',
         txn text,
         google_txn text,
         paid_to text NOT NULL DEFAULT '',
         note text NOT NULL DEFAULT '',
         source text NOT NULL CHECK (source IN ('you', 'pika', 'api')),
         app text NOT NULL DEFAULT '',
         app_key text,
         external_id text,
         file text,
         created_at timestamptz NOT NULL DEFAULT now(),
         updated_at timestamptz NOT NULL DEFAULT now(),
         deleted_at timestamptz
       )`
    )
    await query(
      `CREATE INDEX IF NOT EXISTS money_payments_day ON ${PAYMENTS} (owner, day)`
    )
    await query(
      `CREATE INDEX IF NOT EXISTS money_payments_changed ON ${PAYMENTS} (owner, updated_at, id)`
    )
    // The same transfer can't be written down twice, whoever tries: a form, Pika or another app.
    await query(
      `CREATE UNIQUE INDEX IF NOT EXISTS money_payments_txn ON ${PAYMENTS} (owner, txn) WHERE deleted_at IS NULL`
    )
    await query(
      `CREATE UNIQUE INDEX IF NOT EXISTS money_payments_google ON ${PAYMENTS} (owner, google_txn) WHERE deleted_at IS NULL`
    )
    await query(
      `CREATE UNIQUE INDEX IF NOT EXISTS money_payments_external ON ${PAYMENTS} (owner, app_key, external_id)`
    )
    await query(
      `CREATE TABLE IF NOT EXISTS ${FILES} (
         id text PRIMARY KEY,
         owner text NOT NULL,
         type text NOT NULL,
         bytes bytea NOT NULL,
         created_at timestamptz NOT NULL DEFAULT now()
       )`
    )
    await query(
      `CREATE TABLE IF NOT EXISTS ${CHATS} (
         id text PRIMARY KEY,
         owner text NOT NULL,
         title text NOT NULL,
         created_at timestamptz NOT NULL DEFAULT now(),
         updated_at timestamptz NOT NULL DEFAULT now()
       )`
    )
    await query(
      `CREATE INDEX IF NOT EXISTS money_chats_owner ON ${CHATS} (owner, updated_at)`
    )
    await query(
      `CREATE TABLE IF NOT EXISTS ${MESSAGES} (
         id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
         owner text NOT NULL,
         chat text NOT NULL REFERENCES ${CHATS} (id) ON DELETE CASCADE,
         who text NOT NULL CHECK (who IN ('you', 'pika')),
         content text NOT NULL,
         extra jsonb NOT NULL DEFAULT '{}',
         created_at timestamptz NOT NULL DEFAULT now()
       )`
    )
    await query(
      `CREATE INDEX IF NOT EXISTS money_messages_chat ON ${MESSAGES} (chat, id)`
    )
  })

/** A table, or the whole schema, isn't there: the first time, or after the database was emptied from outside. */
const isMissing = (error: unknown) =>
  error instanceof PostgresError &&
  (error.code === "42P01" || error.code === "3F000")

/** Runs `work`, and makes the tables first where there are none. Looking every time would cost a trip each. */
export async function withTables<T>(
  database: Database,
  work: (database: Database) => Promise<T>
): Promise<T> {
  try {
    return await work(database)
  } catch (error) {
    if (!isMissing(error)) throw error
    await prepare(database)
    return work(database)
  }
}

/** Another payment has the same transaction ID. */
export const isTaken = (error: unknown) =>
  error instanceof PostgresError && error.code === "23505"

const ISO = `'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'`
const stamp = (column: string, as: string) =>
  `to_char(${column} AT TIME ZONE 'UTC', ${ISO}) AS "${as}"`

const PAYEE_ROW = `id, name, kind, data, ${stamp("created_at", "createdAt")}, ${stamp("updated_at", "updatedAt")}`
type PayeeRow = {
  id: string
  name: string
  kind: PayeeDraft["kind"]
  data: Partial<PayeeDraft>
  createdAt: string
  updatedAt: string
}
const payeeOf = ({ data, ...row }: PayeeRow): Payee => ({
  total: null,
  rates: [],
  dueDay: null,
  start: null,
  until: null,
  note: "",
  ...data,
  ...row,
})

const PAYMENT_ROW = `id, payee, amount::float8 AS amount, to_char(day, 'YYYY-MM-DD') AS day, time, month, method,
  coalesce(txn, '') AS txn, coalesce(google_txn, '') AS google, paid_to AS "paidTo", note, source, app, file,
  ${stamp("created_at", "createdAt")}, ${stamp("updated_at", "updatedAt")}`

/** Everything the page shows. */
export async function readLedger(
  { query }: Database,
  owner: string
): Promise<Ledger> {
  const [found] = await query<{ payees: PayeeRow[]; payments: Payment[] }>(
    `SELECT
       (SELECT coalesce(json_agg(p), '[]') FROM (
          SELECT ${PAYEE_ROW} FROM ${PAYEES}
          WHERE owner = $1 AND deleted_at IS NULL ORDER BY created_at, id) p) AS payees,
       (SELECT coalesce(json_agg(p), '[]') FROM (
          SELECT ${PAYMENT_ROW} FROM ${PAYMENTS}
          WHERE owner = $1 AND deleted_at IS NULL ORDER BY day DESC, time DESC NULLS LAST, id
          LIMIT ${LIMITS.payments}) p) AS payments`,
    [owner]
  )
  return { payees: found.payees.map(payeeOf), payments: found.payments }
}

/* Who is paid */

const split = ({ name, kind, ...data }: PayeeDraft) => ({
  name,
  kind,
  data: JSON.stringify(data),
})

/** Null when there would be too many. */
export async function insertPayee(
  { query }: Database,
  owner: string,
  id: string,
  draft: PayeeDraft
): Promise<Payee | null> {
  const { name, kind, data } = split(draft)
  const [made] = await query<PayeeRow>(
    `INSERT INTO ${PAYEES} (id, owner, name, kind, data)
     SELECT $1, $2, $3, $4, $5::jsonb
     WHERE (SELECT count(*) FROM ${PAYEES} WHERE owner = $2 AND deleted_at IS NULL) < ${LIMITS.payees}
     RETURNING ${PAYEE_ROW}`,
    [id, owner, name, kind, data]
  )
  return made ? payeeOf(made) : null
}

export async function updatePayee(
  { query }: Database,
  owner: string,
  id: string,
  draft: PayeeDraft
): Promise<Payee | null> {
  const { name, kind, data } = split(draft)
  const [saved] = await query<PayeeRow>(
    `UPDATE ${PAYEES} SET name = $3, kind = $4, data = $5::jsonb, updated_at = now()
     WHERE id = $1 AND owner = $2 AND deleted_at IS NULL RETURNING ${PAYEE_ROW}`,
    [id, owner, name, kind, data]
  )
  return saved ? payeeOf(saved) : null
}

/** Deletes someone with everything they were paid. It can be undone with `restorePayee`. */
export async function removePayee(
  { query }: Database,
  owner: string,
  id: string
): Promise<boolean> {
  const [{ gone }] = await query<{ gone: number }>(
    `WITH gone AS (
       UPDATE ${PAYEES} SET deleted_at = now(), updated_at = now()
       WHERE id = $1 AND owner = $2 AND deleted_at IS NULL RETURNING id
     ), with_them AS (
       UPDATE ${PAYMENTS} SET deleted_at = now(), updated_at = now()
       WHERE payee = $1 AND owner = $2 AND deleted_at IS NULL AND EXISTS (SELECT 1 FROM gone)
     )
     SELECT count(*)::int AS gone FROM gone`,
    [id, owner]
  )
  return gone > 0
}

/** Brings someone back, with the payments that were deleted in the same moment. */
export async function restorePayee(
  { query }: Database,
  owner: string,
  id: string
): Promise<boolean> {
  const [{ back }] = await query<{ back: number }>(
    `WITH was AS (
       SELECT id, deleted_at FROM ${PAYEES} WHERE id = $1 AND owner = $2 AND deleted_at IS NOT NULL
     ), back AS (
       UPDATE ${PAYEES} p SET deleted_at = NULL, updated_at = now() FROM was WHERE p.id = was.id RETURNING p.id
     ), with_them AS (
       UPDATE ${PAYMENTS} p SET deleted_at = NULL, updated_at = now() FROM was
       WHERE p.payee = was.id AND p.owner = $2 AND p.deleted_at = was.deleted_at
     )
     SELECT count(*)::int AS back FROM back`,
    [id, owner]
  )
  return back > 0
}

/* Payments */

const fields = (draft: PaymentDraft) => [
  draft.payee,
  draft.amount,
  draft.day,
  draft.time,
  draft.month,
  draft.method,
  // No ID is nothing and not an empty text: two payments without one are not the same payment.
  draft.txn || null,
  draft.google || null,
  draft.paidTo,
  draft.note,
]

export type From = {
  source: Source
  /** The other app, its key, and its own number for the payment. */
  app?: string
  appKey?: string
  externalId?: string | null
  file?: string | null
}

/** Writes a payment down. Null when the one it is for isn't there. Throws when its transaction ID is taken. */
export async function insertPayment(
  { query }: Database,
  owner: string,
  id: string,
  draft: PaymentDraft,
  { source, app = "", appKey, externalId, file }: From
): Promise<Payment | null> {
  const [made] = await query<Payment>(
    `INSERT INTO ${PAYMENTS}
       (id, owner, payee, amount, day, time, month, method, txn, google_txn, paid_to, note,
        source, app, app_key, external_id, file)
     SELECT $1, $2, p.id, $4, $5::date, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17
     FROM ${PAYEES} p WHERE p.id = $3 AND p.owner = $2 AND p.deleted_at IS NULL
     RETURNING ${PAYMENT_ROW}`,
    [
      id,
      owner,
      ...fields(draft),
      source,
      app,
      appKey ?? null,
      externalId || null,
      file ?? null,
    ]
  )
  return made ?? null
}

export async function updatePayment(
  { query }: Database,
  owner: string,
  id: string,
  draft: PaymentDraft
): Promise<Payment | null> {
  const [saved] = await query<Payment>(
    `UPDATE ${PAYMENTS} SET payee = $3, amount = $4, day = $5::date, time = $6, month = $7, method = $8,
       txn = $9, google_txn = $10, paid_to = $11, note = $12, updated_at = now()
     WHERE id = $1 AND owner = $2 AND deleted_at IS NULL
       AND EXISTS (SELECT 1 FROM ${PAYEES} p WHERE p.id = $3 AND p.owner = $2 AND p.deleted_at IS NULL)
     RETURNING ${PAYMENT_ROW}`,
    [id, owner, ...fields(draft)]
  )
  return saved ?? null
}

export async function findPayment(
  { query }: Database,
  owner: string,
  id: string
): Promise<Payment | null> {
  const [found] = await query<Payment>(
    `SELECT ${PAYMENT_ROW} FROM ${PAYMENTS} WHERE id = $1 AND owner = $2 AND deleted_at IS NULL`,
    [id, owner]
  )
  return found ?? null
}

/** The payment that has one of these IDs already, with the name of who it was for. */
export async function findByReference(
  { query }: Database,
  owner: string,
  { txn, google }: Pick<PaymentDraft, "txn" | "google">
): Promise<(Payment & { name: string }) | null> {
  const [found] = await query<Payment & { name: string }>(
    `SELECT ${PAYMENT_ROW}, (SELECT name FROM ${PAYEES} e WHERE e.id = m.payee) AS name
     FROM ${PAYMENTS} m WHERE owner = $1 AND deleted_at IS NULL AND (txn = $2 OR google_txn = $3) LIMIT 1`,
    [owner, txn || null, google || null]
  )
  return found ?? null
}

export async function removePayment(
  { query }: Database,
  owner: string,
  id: string
): Promise<boolean> {
  const gone = await query(
    `UPDATE ${PAYMENTS} SET deleted_at = now(), updated_at = now()
     WHERE id = $1 AND owner = $2 AND deleted_at IS NULL RETURNING id`,
    [id, owner]
  )
  return gone.length > 0
}

/** Brings a payment back. Throws when its transaction ID was used for another one in the meantime. */
export async function restorePayment(
  { query }: Database,
  owner: string,
  id: string
): Promise<boolean> {
  const back = await query(
    `UPDATE ${PAYMENTS} m SET deleted_at = NULL, updated_at = now()
     WHERE id = $1 AND owner = $2 AND deleted_at IS NOT NULL
       AND EXISTS (SELECT 1 FROM ${PAYEES} p WHERE p.id = m.payee AND p.deleted_at IS NULL)
     RETURNING id`,
    [id, owner]
  )
  return back.length > 0
}

/** Takes out for good what was deleted long ago, and the files that nothing shows any more. */
export async function tidyUp({ query }: Database, owner: string) {
  const old = `deleted_at < now() - interval '${DELETED_KEPT_DAYS} days'`
  await query(`DELETE FROM ${PAYMENTS} WHERE owner = $1 AND ${old}`, [owner])
  await query(`DELETE FROM ${PAYEES} WHERE owner = $1 AND ${old}`, [owner])
  await query(
    `DELETE FROM ${FILES} f WHERE owner = $1 AND created_at < now() - interval '1 day'
       AND NOT EXISTS (SELECT 1 FROM ${PAYMENTS} p WHERE p.owner = $1 AND p.file = f.id)
       AND NOT EXISTS (SELECT 1 FROM ${MESSAGES} m WHERE m.owner = $1
         AND (m.extra #>> '{image,file}' = f.id OR m.extra #>> '{voice,file}' = f.id))`,
    [owner]
  )
}

/* What another app reads and writes */

export type ApiPayment = Payment & {
  externalId: string | null
  deleted: boolean
  /** Of the change, as exactly as Postgres counts: two in the same millisecond keep their order. */
  cursor: string
}
const API_ROW = `${PAYMENT_ROW}, external_id AS "externalId", (deleted_at IS NOT NULL) AS deleted,
  to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US') || '_' || id AS cursor`

/** Payments in the order they were changed, so that an app can go on where it stopped. */
export const listPayments = (
  { query }: Database,
  owner: string,
  {
    payee,
    from,
    to,
    since,
    after,
    limit,
    deleted,
  }: {
    payee?: string
    from?: string
    to?: string
    /** Changed at this time or later. */
    since?: string
    /** The `cursor` of the last one that was read. */
    after?: { at: string; id: string }
    limit: number
    /** With those that were deleted. */
    deleted: boolean
  }
) =>
  query<ApiPayment>(
    `SELECT ${API_ROW} FROM ${PAYMENTS}
     WHERE owner = $1
       AND ($2::text IS NULL OR payee = $2)
       AND ($3::date IS NULL OR day >= $3::date)
       AND ($4::date IS NULL OR day <= $4::date)
       AND ($5::timestamptz IS NULL OR updated_at >= $5::timestamptz)
       AND ($6::text IS NULL OR (updated_at, id) > (($6 || 'Z')::timestamptz, $7::text))
       AND ($8::boolean OR deleted_at IS NULL)
     ORDER BY updated_at, id LIMIT $9`,
    [
      owner,
      payee ?? null,
      from ?? null,
      to ?? null,
      since ?? null,
      after?.at ?? null,
      after?.id ?? null,
      deleted,
      limit,
    ]
  )

export async function findForApi(
  { query }: Database,
  owner: string,
  by: { id: string } | { appKey: string; externalId: string }
): Promise<ApiPayment | null> {
  const [found] = await ("id" in by
    ? query<ApiPayment>(
        `SELECT ${API_ROW} FROM ${PAYMENTS} WHERE owner = $1 AND id = $2`,
        [owner, by.id]
      )
    : query<ApiPayment>(
        `SELECT ${API_ROW} FROM ${PAYMENTS} WHERE owner = $1 AND app_key = $2 AND external_id = $3`,
        [owner, by.appKey, by.externalId]
      ))
  return found ?? null
}

/** Someone on the list by name, however it is written. */
export async function findPayee(
  { query }: Database,
  owner: string,
  by: { id: string } | { name: string }
): Promise<Payee | null> {
  const [found] = await query<PayeeRow>(
    `SELECT ${PAYEE_ROW} FROM ${PAYEES} WHERE owner = $1 AND deleted_at IS NULL
       AND ${"id" in by ? "id = $2" : "lower(name) = lower($2)"} ORDER BY created_at LIMIT 1`,
    [owner, "id" in by ? by.id : by.name]
  )
  return found ? payeeOf(found) : null
}

/* Files */

export const insertFile = (
  { query }: Database,
  owner: string,
  { id, type, bytes }: { id: string; type: string; bytes: Buffer }
) =>
  query(
    `INSERT INTO ${FILES} (id, owner, type, bytes) VALUES ($1, $2, $3, $4)`,
    [id, owner, type, bytes]
  )

export async function readFile(
  { query }: Database,
  owner: string,
  id: string
): Promise<{ type: string; bytes: Buffer } | null> {
  const [found] = await query<{ type: string; bytes: Buffer }>(
    `SELECT type, bytes FROM ${FILES} WHERE id = $1 AND owner = $2`,
    [id, owner]
  )
  return found ?? null
}

/* The chats with Pika */

const CHAT_ROW = `id, title, ${stamp("updated_at", "updatedAt")}`

export const readChats = ({ query }: Database, owner: string) =>
  query<Chat>(
    `SELECT ${CHAT_ROW} FROM ${CHATS} WHERE owner = $1 ORDER BY updated_at DESC, id LIMIT ${LIMITS.chats}`,
    [owner]
  )

type MessageRow = {
  id: string
  who: Message["who"]
  text: string
  extra: unknown
  at: string
}
const MESSAGE_ROW = `id, who, content AS text, extra, ${stamp("created_at", "at")}`
const messageOf = ({ id, extra, ...row }: MessageRow): Message => {
  const read = extraShape.safeParse(extra)
  return { ...row, id: Number(id), ...(read.success ? read.data : {}) }
}

/** The end of a chat, oldest first. */
export async function readMessages(
  { query }: Database,
  owner: string,
  chat: string,
  most: number
): Promise<Message[]> {
  const rows = await query<MessageRow>(
    `SELECT ${MESSAGE_ROW} FROM ${MESSAGES} m WHERE owner = $1 AND chat = $2 ORDER BY m.id DESC LIMIT $3`,
    [owner, chat, most]
  )
  return rows.reverse().map(messageOf)
}

/** Keeps what was said and answered. A chat that isn't there yet is made. To be called inside `together`. */
export async function keepTurn(
  { query }: Database,
  owner: string,
  chat: { id: string; title: string },
  turn: { who: Message["who"]; text: string; extra: Extra }[]
): Promise<{ chat: Chat; messages: Message[] } | null> {
  const [kept] = await query<Chat>(
    `INSERT INTO ${CHATS} AS c (id, owner, title) VALUES ($1, $2, $3)
       ON CONFLICT (id) DO UPDATE SET updated_at = now() WHERE c.owner = $2
       RETURNING ${CHAT_ROW}`,
    [chat.id, owner, chat.title]
  )
  // The id belongs to somebody else's chat.
  if (!kept) return null
  const messages: Message[] = []
  // One after the other: their numbers are their order.
  for (const { who, text, extra } of turn) {
    const [row] = await query<MessageRow>(
      `INSERT INTO ${MESSAGES} (owner, chat, who, content, extra)
         VALUES ($1, $2, $3, $4, $5::jsonb) RETURNING ${MESSAGE_ROW}`,
      [owner, chat.id, who, text, JSON.stringify(extra)]
    )
    messages.push(messageOf(row))
  }
  return { chat: kept, messages }
}

export async function findMessage(
  { query }: Database,
  owner: string,
  id: number
): Promise<Message | null> {
  const [found] = await query<MessageRow>(
    `SELECT ${MESSAGE_ROW} FROM ${MESSAGES} WHERE id = $1 AND owner = $2`,
    [id, owner]
  )
  return found ? messageOf(found) : null
}

/** Puts a card of a message in another state, while it is still open. False when it was pressed before. */
export async function settleCard(
  { query }: Database,
  owner: string,
  message: number,
  at: number,
  state: "open" | "taken" | "declined",
  from: "open" | "taken" = "open"
): Promise<boolean> {
  const done = await query(
    `UPDATE ${MESSAGES} SET extra = jsonb_set(extra, ARRAY['cards', $3::text, 'state'], to_jsonb($4::text))
     WHERE id = $1 AND owner = $2 AND extra #>> ARRAY['cards', $3::text, 'state'] = $5 RETURNING id`,
    [message, owner, String(at), state, from]
  )
  return done.length > 0
}

/** Remembers what was made with a card. */
export const markMade = (
  { query }: Database,
  owner: string,
  message: number,
  at: number,
  made: { payee: string; payment: string | null }
) =>
  query(
    `UPDATE ${MESSAGES} SET extra = jsonb_set(extra, ARRAY['cards', $3::text, 'made'], $4::jsonb)
     WHERE id = $1 AND owner = $2`,
    [message, owner, String(at), JSON.stringify(made)]
  )

export async function renameChat(
  { query }: Database,
  owner: string,
  id: string,
  title: string
): Promise<boolean> {
  const done = await query(
    `UPDATE ${CHATS} SET title = $3 WHERE id = $1 AND owner = $2 RETURNING id`,
    [id, owner, title]
  )
  return done.length > 0
}

/** Deletes a chat with its voice messages, and with the pictures that no payment shows as its proof. */
export const removeChat = (
  { query, together }: Database,
  owner: string,
  id: string
) =>
  together(async () => {
    await query(
      `DELETE FROM ${FILES} f USING ${MESSAGES} m
       WHERE m.chat = $1 AND m.owner = $2 AND f.owner = $2
         AND f.id IN (m.extra #>> '{image,file}', m.extra #>> '{voice,file}')
         AND NOT EXISTS (SELECT 1 FROM ${PAYMENTS} p WHERE p.owner = $2 AND p.file = f.id)`,
      [id, owner]
    )
    await query(`DELETE FROM ${CHATS} WHERE id = $1 AND owner = $2`, [
      id,
      owner,
    ])
  })

/** Notes another app's own number on a payment that was there first. One that has a number keeps it. */
export const adoptPayment = (
  { query }: Database,
  owner: string,
  id: string,
  { appKey, externalId }: { appKey: string; externalId: string }
) =>
  query(
    `UPDATE ${PAYMENTS} SET app_key = $3, external_id = $4
     WHERE id = $1 AND owner = $2 AND external_id IS NULL`,
    [id, owner, appKey, externalId]
  )
