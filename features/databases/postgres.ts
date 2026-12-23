/**
 * What can be known about a Postgres connection URL without connecting: its parts, and a version with the password
 * left out. Shared by the credential form (in the browser) and the server. Written up in documentation/FILE_CHATS.md.
 */
import { hostProblem, readPart, tidyHost } from "./host"

export const POSTGRES_URL_EXAMPLE =
  "postgresql://user:password@host.neon.tech/database"

export type PostgresTarget = {
  /** Without the brackets of an IPv6 address. */
  host: string
  port: number
  user: string
  password: string
  database: string
  /** Whether the server has to prove who it is. Only `sslmode=no-verify`, which people have to ask for, turns it off. */
  verified: boolean
}

export type PostgresUrl =
  /** `url` is only the URL, taken out of what was pasted around it. */
  | { ok: true; url: string; target: PostgresTarget }
  | { ok: false; message: string }

const DEFAULT_PORT = 5432

/** User and password run up to the last "@": a password that wasn't percent-encoded can have one, or a "/" or "#". */
const PARTS =
  /^postgres(?:ql)?:\/\/(?:(.*)@)?(\[[^\]]*\]|[^:/?#@]*)(?::([^/?#]*))?(?:\/([^?#]*))?(?:\?([^#]*))?(?:#.*)?$/i

const no = (message: string): PostgresUrl => ({ ok: false, message })

/**
 * Reads a connection URL, also when it is inside a `psql '…'` command or a line of an .env file, which is how some
 * providers hand it out. This only judges the shape and the name of the host.
 */
export function parsePostgresUrl(text: string): PostgresUrl {
  const pasted = text.trim()
  if (!pasted)
    return no(`Paste the connection URL, like ${POSTGRES_URL_EXAMPLE}`)
  if (/^jdbc:/i.test(pasted))
    return no(
      "That is the version for Java. Copy the plain connection string instead: it starts with postgresql://"
    )
  const url = /(?:^|[\s'"=])(postgres(?:ql)?:\/\/[^\s'"]+)/i.exec(pasted)?.[1]
  if (!url)
    return no(
      /^https?:/i.test(pasted)
        ? "That is a web address. Press Connect in your database's dashboard and copy the connection string, which starts with postgresql://"
        : `A Postgres connection URL starts with postgresql://, like ${POSTGRES_URL_EXAMPLE}`
    )
  const parts = PARTS.exec(url)
  if (!parts)
    return no(
      `That does not read as a connection URL. It looks like ${POSTGRES_URL_EXAMPLE}`
    )
  const [, signIn = "", rawHost, rawPort, rawDatabase = "", query = ""] = parts

  const host = tidyHost(rawHost)
  if (!host)
    return no(
      `The URL has no host in it. It looks like ${POSTGRES_URL_EXAMPLE}`
    )
  const problem = hostProblem(host)
  if (problem) return no(problem)

  const port = rawPort ? Number(rawPort) : DEFAULT_PORT
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    return no(`${rawPort.slice(0, 20)} is not a valid port.`)

  const colon = signIn.indexOf(":")
  const user = readPart(colon < 0 ? signIn : signIn.slice(0, colon))
  const password = colon < 0 ? "" : readPart(signIn.slice(colon + 1))
  if (!user || !password)
    return no(
      `The URL has no ${user ? "password" : "user name"} in it. Copy the whole connection string, like ${POSTGRES_URL_EXAMPLE}`
    )
  if (/^[*•.…]+$/.test(password))
    return no(
      "The password is hidden in what you pasted. Use your provider's copy button, which copies the real one."
    )
  if (/^\[.*\]$|^<.*>$|^your[-_ ]?(database[-_ ]?)?password$/i.test(password))
    return no(
      "Put your database's password in place of the part in brackets, and take the brackets away."
    )
  const database = readPart(rawDatabase)
  if (!database)
    return no(
      "The URL stops after the host. It has to end with the name of the database, like /postgres or /neondb."
    )
  // Each of these ends at a zero byte in what is sent to the server.
  if (
    /[\u0000-\u001f\u007f]/.test(user + password + database) ||
    user.length > 256 ||
    password.length > 1024 ||
    database.length > 256
  )
    return no(
      "The URL has a character that can't be used here. Copy it again from your provider."
    )
  const verified = !/(^|&)sslmode=no-verify(&|$)/i.test(query)
  return {
    ok: true,
    url,
    target: { host, port, user, password, database, verified },
  }
}

/** Supabase's own servers prove who they are with a certificate of its own making. */
export const isSupabase = (host: string) =>
  /\.supabase\.(co|com|net)$/.test(host)

/** Supabase's direct address, which only exists over IPv6 on its free plan. Its pooler has both. */
export const isDirectSupabase = (host: string) =>
  isSupabase(host) && host.startsWith("db.")

/**
 * Where it points, without the password: enough to recognise the database, never enough to use it. All projects of a
 * Supabase region share one host and are told apart by the user, so there that is kept too.
 */
export function maskPostgresUrl({
  host,
  port,
  user,
  database,
}: PostgresTarget): string {
  const who = isSupabase(host) && user.includes(".") ? `${user}@` : ""
  const where = host.includes(":") ? `[${host}]` : host
  return `postgresql://${who}${where}${port === DEFAULT_PORT ? "" : `:${port}`}/${database}`
}
