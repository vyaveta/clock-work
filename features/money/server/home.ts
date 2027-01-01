import "server-only"
import {
  homeIn,
  openable,
  savedDatabases,
} from "@/features/databases/server/connected"
import {
  PostgresError,
  withPostgres,
  type Database,
} from "@/features/databases/server/postgres"
import { LearningError } from "@/features/learning/server/errors"
import { getMongoDatabase } from "@/lib/mongodb"
import { DEFAULT_CURRENCY } from "../options"
import * as library from "./library"

/**
 * Where someone's payments are. Every amount, screenshot and word of the chat is only in a database of their own, which
 * they connect with its URL. The app remembers which one that is, and the currency.
 */

type HomeDoc = {
  /** The person's id. */
  _id: string
  credentialId?: string
  database?: string
  currency?: string
  /** Their time zone, so that another app's questions are answered by their day. */
  zone?: string
  updatedAt: Date
}
const homes = async () =>
  (await getMongoDatabase()).collection<HomeDoc>("money")

export const changeHome = async (
  userId: string,
  change: Partial<Omit<HomeDoc, "_id" | "updatedAt">>
) =>
  (await homes()).updateOne(
    { _id: userId },
    { $set: { ...change, updatedAt: new Date() } },
    { upsert: true }
  )

const locate = async (userId: string) => {
  const [kept, databases] = await Promise.all([
    homes().then((all) => all.findOne({ _id: userId })),
    savedDatabases(userId),
  ])
  return { kept, databases, ...homeIn(kept, databases) }
}

/** What the page has to know before any database is opened. */
export async function moneyOverview(userId: string) {
  const { kept, databases, home } = await locate(userId)
  return {
    place: home,
    /** Whether the page was ever opened with a database. */
    isUsed: kept?.database !== undefined,
    /** Null until they, or their time zone, said which. */
    currency: kept?.currency ?? null,
    databases: databases.map(({ id, name, address }) => ({
      id,
      name,
      address,
    })),
  }
}
export type MoneyOverview = Awaited<ReturnType<typeof moneyOverview>>

const PROBLEMS = {
  none: "Connect a database first: it is where your payments are kept.",
  choose: "Choose which of your databases your payments go in.",
  lost: "The database with your payments is not connected any more. Save its connection URL under Credentials again, and everything is back.",
}

/** There is no database to open, and trying again won't help. */
export const NOT_CONNECTED = 424

/** Runs `work` in the database with someone's payments. The first time, it is remembered as theirs. */
export async function atHome<T>(
  userId: string,
  work: (database: Database, currency: string, zone: string) => Promise<T>
): Promise<T> {
  const { kept, found, home } = await locate(userId)
  if (!found || home.kind !== "ready")
    throw new LearningError(
      PROBLEMS[home.kind === "ready" ? "none" : home.kind],
      NOT_CONNECTED
    )
  const { url, id, address } = openable(found)
  const currency = kept?.currency ?? DEFAULT_CURRENCY
  try {
    const done = await withPostgres(url, (database) =>
      library.withTables(database, (ready) =>
        work(ready, currency, kept?.zone ?? "UTC")
      )
    )
    if (kept?.credentialId !== id || kept.database !== address)
      await changeHome(userId, { credentialId: id, database: address })
    return done
  } catch (error) {
    throw error instanceof PostgresError
      ? new LearningError(error.message, 502)
      : error
  }
}

/** Keeps the payments in this one of someone's databases from now on, with what is in there already. */
export async function chooseDatabase(userId: string, to: string) {
  const { databases } = await locate(userId)
  const next = databases.find(({ id }) => id === to)
  if (!next)
    throw new LearningError(
      "That database is not connected any more. Choose another.",
      404
    )
  await changeHome(userId, { credentialId: next.id, database: next.address })
}
