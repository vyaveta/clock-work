import "server-only"
import net from "node:net"
import tls from "node:tls"
import { Client, type QueryResultRow } from "pg"
import {
  isDirectSupabase,
  isSupabase,
  parsePostgresUrl,
  type PostgresTarget,
} from "../postgres"
import { publicAddressesOf } from "./lookup"
import { SUPABASE_ROOT_CA } from "./supabase-ca"

/**
 * Connecting to a Postgres database that belongs to the person: one connection for a few queries, then it closes.
 *
 * The connection URL is typed by users, so a connection is made like this:
 * - The host name is looked up here, every address it has must be on the public internet, and the address that was
 *   checked is the one connected to: a name can't point this server at its own network.
 * - The connection is always encrypted, and the server has to prove that it is the one in the URL.
 * - The library fills in what is missing from this server's own environment, such as its password. So nothing is ever
 *   missing: parsePostgresUrl refuses a URL without a user, a password or a database.
 * - Time, and the size of the answers, are capped, because the other end isn't trusted either.
 */

export type PostgresFailure =
  /** It is on a private network, or the saved URL can't be read. */
  | "address"
  | "connect"
  | "auth"
  /** It doesn't have what is needed, like pgvector. */
  | "missing"
  | "full"
  | "timeout"
  | "query"

export class PostgresError extends Error {
  constructor(
    message: string,
    readonly kind: PostgresFailure,
    /** Postgres' own code for it, like "42P01" for a table that doesn't exist. */
    readonly code?: string
  ) {
    super(message)
    this.name = "PostgresError"
  }
}

/** An open connection. Values go beside the text of a query, never in it, so nothing in a file can become a command. */
export type Database = {
  query: <Row extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: unknown[]
  ) => Promise<Row[]>
  /** All of it, or none of it. */
  together: <T>(work: () => Promise<T>) => Promise<T>
}

export type OpenOptions = {
  /** Tests only: where the host is, for a database on this computer. Everything else is looked up and checked. */
  addresses?: string[]
  /** Tests only: connect without encryption, or trust another certificate. */
  tls?: false | tls.ConnectionOptions
  connectWithinMs?: number
  answerWithinMs?: number
  mostBytes?: number
}

/** A database on a free plan sleeps when it isn't used, and takes a few seconds to wake up. */
const CONNECT_WITHIN_MS = 12_000
const ANSWER_WITHIN_MS = 20_000
const MAX_ADDRESSES = 3
/** What one connection may send back before it is cut off: far more than any answer needs. */
const MOST_BYTES = 64 * 1024 * 1024

const POOLER_HINT =
  "This is Supabase's direct address, which needs IPv6 on the free plan. Press Connect in Supabase, choose the Session pooler, and copy that connection string instead."

/** What went wrong, in words for the person whose database it is. */
export function explainPostgres(
  error: unknown,
  { host, port, database }: Pick<PostgresTarget, "host" | "port" | "database">
): PostgresError {
  if (error instanceof PostgresError) return error
  const { code = "", message = "" } = (error ?? {}) as {
    code?: string
    message?: string
  }
  const where = `${host}:${port}`
  const said = message.replace(/\s+/g, " ").trim().slice(0, 240)
  const as = (kind: PostgresFailure, text: string) =>
    new PostgresError(text, kind, code || undefined)

  // From Postgres itself, or the pooler in front of it.
  if (code === "28P01" || code === "28000" || /password auth/i.test(message))
    return as(
      "auth",
      "The database did not accept the user name or password in the connection URL. Copy the URL again, or set a new password in its dashboard."
    )
  if (/tenant or user not found|tenant\/user .* not found/i.test(message))
    return as(
      "auth",
      "Supabase doesn't know this project. Copy the whole connection string again: the user name and the region in it have to be your project's."
    )
  if (code === "3D000")
    return as("auth", `There is no database called “${database}” there.`)
  if (code === "53100" || /size limit|disk (is )?full|quota/i.test(message))
    return as("full", `Your database is full or over its plan: ${said}`)
  if (
    /extension "vector" is not available|extension control file.*vector/i.test(
      message
    )
  )
    return as("missing", NO_VECTOR)
  if (code === "42501")
    return as(
      "auth",
      "The user in the connection URL may not make tables in this database. Use the owner's connection URL."
    )
  if (code === "57P03" || /starting up|waking/i.test(message))
    return as("connect", "The database is waking up. Try again in a moment.")
  if (code === "53300" || /too many (clients|connections)/i.test(message))
    return as(
      "connect",
      "The database has too many connections open right now."
    )
  if (/^[0-9A-Z]{5}$/.test(code)) return as("query", `Postgres said: ${said}`)

  // From the way there.
  if (/query read timeout/i.test(message))
    return as("timeout", `${host} took too long to answer.`)
  if (/does not support ssl/i.test(message))
    return as(
      "connect",
      `${where} doesn't offer an encrypted connection, and Clock Work doesn't use any other.`
    )
  if (/CERT|SELF_SIGNED|ALTNAME|UNABLE_TO_VERIFY/i.test(code))
    return as(
      "connect",
      `${host} has a certificate that Clock Work can't check. If this is your own server and you trust it, put ?sslmode=no-verify at the end of the connection URL.`
    )
  if (isDirectSupabase(host)) return as("connect", POOLER_HINT)
  if (code === "ECONNREFUSED")
    return as(
      "connect",
      `${where} refused the connection. Check the host and port.`
    )
  if (/timeout/i.test(message) || code === "ETIMEDOUT")
    return as(
      "connect",
      `${where} did not answer. Check the host and port, and that the database is running: a free one can be paused when it isn't used for a while.`
    )
  if (/terminated|closed|ECONNRESET|EPIPE/i.test(`${code} ${message}`))
    return as(
      "connect",
      `${host} closed the connection. It may still be waking up, so try again in a moment. If that doesn't help, see in its dashboard whether the project is paused.`
    )
  return as("connect", `Could not connect to ${where}: ${said || code}`)
}

export const NO_VECTOR =
  "This Postgres doesn't have pgvector, which finds the right parts of a file. Neon and Supabase have it on their free plans."

const certificateFor = ({
  host,
  verified,
}: PostgresTarget): tls.ConnectionOptions => ({
  servername: net.isIP(host) ? undefined : host,
  ...(verified
    ? isSupabase(host)
      ? { ca: [...tls.rootCertificates, SUPABASE_ROOT_CA] }
      : {}
    : { rejectUnauthorized: false }),
})

async function connectTo(
  address: string,
  target: PostgresTarget,
  options: OpenOptions,
  withinMs: number
) {
  const socket = new net.Socket()
  const client = new Client({
    // The address that was checked, not the name.
    host: address,
    port: target.port,
    user: target.user,
    password: target.password,
    database: target.database,
    application_name: "Clock Work",
    ssl:
      options.tls === false
        ? false
        : { ...certificateFor(target), ...options.tls },
    stream: () => socket,
    connectionTimeoutMillis: withinMs,
    query_timeout: options.answerWithinMs ?? ANSWER_WITHIN_MS,
  })
  // A connection that drops between two queries. The next query says so.
  client.on("error", () => {})
  const most = options.mostBytes ?? MOST_BYTES
  const tooMuch = () =>
    socket.bytesRead > most
      ? new PostgresError(`${target.host} sent too much at once.`, "query")
      : null
  // While an answer is still coming in. One that came in between two looks is caught after it.
  const meter = setInterval(() => {
    const problem = tooMuch()
    if (problem) socket.destroy(problem)
  }, 100)
  const close = () => {
    clearInterval(meter)
    void client.end().catch(() => {})
    // Goodbye is said; whether it is heard doesn't matter.
    setTimeout(() => socket.destroy(), 1_000).unref()
  }
  try {
    await client.connect()
    return { client, close, tooMuch }
  } catch (error) {
    clearInterval(meter)
    socket.destroy()
    throw error
  }
}

async function openPostgres(target: PostgresTarget, options: OpenOptions) {
  const found = options.addresses
    ? { ok: true as const, addresses: options.addresses }
    : await publicAddressesOf(target.host)
  if (!found.ok)
    throw new PostgresError(
      found.kind === "connect" && isDirectSupabase(target.host)
        ? POOLER_HINT
        : found.message,
      found.kind
    )
  const until = Date.now() + (options.connectWithinMs ?? CONNECT_WITHIN_MS)
  let last: unknown
  for (const address of found.addresses.slice(0, MAX_ADDRESSES)) {
    const left = until - Date.now()
    if (left <= 0) break
    try {
      return await connectTo(address, target, options, left)
    } catch (error) {
      last = error
      // Postgres itself said no, and would say the same at its other addresses.
      if (/^[0-9A-Z]{5}$/.test((error as { code?: string })?.code ?? "")) break
    }
  }
  throw explainPostgres(last ?? new Error("timeout"), target)
}

/** Opens a connection, runs `work` and always closes it. Whatever goes wrong is a PostgresError. */
export async function withPostgres<T>(
  url: string,
  work: (database: Database) => Promise<T>,
  options: OpenOptions = {}
): Promise<T> {
  const parsed = parsePostgresUrl(url)
  if (!parsed.ok)
    throw new PostgresError(
      `The saved connection URL can't be used: ${parsed.message}`,
      "address"
    )
  const { target } = parsed
  const { client, close, tooMuch } = await openPostgres(target, options)
  const query: Database["query"] = async (text, values = []) => {
    try {
      const { rows } = await client.query(text, values)
      const problem = tooMuch()
      if (problem) throw problem
      return rows
    } catch (error) {
      throw explainPostgres(error, target)
    }
  }
  try {
    return await work({
      query,
      async together(inside) {
        await query("BEGIN")
        try {
          const done = await inside()
          await query("COMMIT")
          return done
        } catch (error) {
          await query("ROLLBACK").catch(() => {})
          throw error
        }
      },
    })
  } finally {
    close()
  }
}

export type PostgresCheck =
  | { ok: true; note: string }
  | { ok: false; message: string }

/** Connects, signs in and looks at what it can do, without changing anything in the database. */
export async function checkPostgres(
  url: string,
  options: OpenOptions = {}
): Promise<PostgresCheck> {
  try {
    const [found] = await withPostgres(
      url,
      (database) =>
        database.query<{
          version: string
          vector: string | null
          creates: boolean
        }>(
          `SELECT current_setting('server_version') AS version,
                  (SELECT default_version FROM pg_available_extensions WHERE name = 'vector') AS vector,
                  has_database_privilege(current_database(), 'CREATE') AS creates`
        ),
      options
    )
    if (!found.creates)
      return {
        ok: false,
        message:
          "The user in this URL may not make anything in the database. Use the owner's connection URL.",
      }
    const version = found.version.split(/[ .]/)[0]
    return {
      ok: true,
      note: found.vector
        ? `Works: Postgres ${version} with pgvector ${found.vector}`
        : `Works for quests and codebases: Postgres ${version}. Talking about files also needs pgvector, which it doesn't have.`,
    }
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof PostgresError
          ? error.message
          : "Could not check the connection.",
    }
  }
}
