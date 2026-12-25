import "server-only"
import {
  databaseOf,
  openable,
  savedDatabases,
  type Connected,
  type Saved,
} from "@/features/databases/server/connected"
import {
  PostgresError,
  withPostgres,
  type Database,
} from "@/features/databases/server/postgres"
import { LearningError } from "@/features/learning/server/errors"
import { getMongoDatabase } from "@/lib/mongodb"
import { REMINDER_DEFAULTS } from "../options"
import type { DeviceChoice, Settings } from "../types"
import * as library from "./library"

/**
 * Where someone's quests are. What they say, what was done and the talk with Pika are only in a database of their own,
 * which they connect with its URL. The app remembers which one that is, when to remind them and on which devices:
 * one document per person, beside the other campaigns.
 */

export type HomeDoc = {
  /** The person's id. */
  _id: string
  /** The database, by the credential it was saved in and by its address. */
  credentialId?: string
  database?: string
  zone?: string
  morning?: string | null
  evening?: string | null
  timed?: boolean
  calendar?: { id: string; name: string } | null
  autoCalendar?: boolean
  devices?: DeviceChoice
  /** When the next look for something to remind them of is due (ms). One for any other time is out of date. */
  slot?: number
  /** Up to when reminders were sent (ms). */
  reminded?: number
  /** Looks in a row that found the database closed. */
  failures?: number
  /** Why there are no reminders at the moment. */
  problem?: string
  updatedAt: Date
}

export const homes = async () =>
  (await getMongoDatabase()).collection<HomeDoc>("life_quests")

export const findHome = async (userId: string) =>
  (await homes()).findOne({ _id: userId })

export async function changeHome(
  userId: string,
  change: Partial<Omit<HomeDoc, "_id" | "updatedAt">>,
  remove: (keyof HomeDoc)[] = []
) {
  await (
    await homes()
  ).updateOne(
    { _id: userId },
    {
      $set: { ...change, updatedAt: new Date() },
      ...(remove.length
        ? { $unset: Object.fromEntries(remove.map((key) => [key, ""])) }
        : {}),
    },
    { upsert: true }
  )
}

export const settingsOf = (home: HomeDoc | null): Settings => ({
  zone: home?.zone ?? null,
  morning:
    home?.morning === undefined ? REMINDER_DEFAULTS.morning : home.morning,
  evening:
    home?.evening === undefined ? REMINDER_DEFAULTS.evening : home.evening,
  timed: home?.timed ?? REMINDER_DEFAULTS.timed,
  calendar: home?.calendar ?? null,
  autoCalendar: home?.autoCalendar ?? false,
})

/** Whether there is a database for the quests, and if not, what is missing. */
export type Place =
  /** Nothing is connected yet. */
  | { kind: "none" }
  /** There are several, and none was chosen. */
  | { kind: "choose" }
  /** The one with the quests is not connected any more. */
  | { kind: "lost"; address: string }
  | { kind: "ready"; database: Connected }

const plain = ({ id, name, address }: Connected): Connected => ({
  id,
  name,
  address,
})

async function locate(userId: string) {
  const [home, databases] = await Promise.all([
    findHome(userId),
    savedDatabases(userId),
  ])
  const found: Saved | undefined = home?.database
    ? databaseOf(
        { credentialId: home.credentialId ?? "", database: home.database },
        databases
      )
    : databases.length === 1
      ? databases[0]
      : undefined
  const place: Place = found
    ? { kind: "ready", database: plain(found) }
    : home?.database
      ? { kind: "lost", address: home.database }
      : { kind: databases.length ? "choose" : "none" }
  return { home, databases, found, place }
}

/** What the page has to know before any database is opened. */
export async function placeOf(userId: string) {
  const { home, databases, place } = await locate(userId)
  return { home, place, databases: databases.map(plain) }
}

const PROBLEMS = {
  none: "Connect a database first: it is where your quests are kept.",
  choose: "Choose which of your databases your quests go in.",
  lost: "The database with your quests is not connected any more. Save its connection URL under Credentials again, and everything is back.",
}

/** There is no database to open, and trying again won't help. */
export const NOT_CONNECTED = 424

/** The connection to the database with someone's quests. The first time, it is remembered as theirs. */
async function openHome(userId: string) {
  const { home, found, place } = await locate(userId)
  if (!found || place.kind !== "ready")
    throw new LearningError(
      PROBLEMS[place.kind === "ready" ? "none" : place.kind],
      NOT_CONNECTED
    )
  const opened = openable(found)
  if (home?.credentialId !== found.id || home.database !== found.address)
    await changeHome(userId, {
      credentialId: found.id,
      database: found.address,
    })
  return { ...opened, home }
}

/** Opens a database for a moment. What goes wrong is told in words for the person it belongs to. */
async function open<T>(url: string, work: (database: Database) => Promise<T>) {
  try {
    return await withPostgres(url, (database) =>
      library.withTables(database, work)
    )
  } catch (error) {
    throw error instanceof PostgresError
      ? new LearningError(error.message, 502)
      : error
  }
}

/** Runs `work` in the database with someone's quests. */
export async function atHome<T>(
  userId: string,
  work: (database: Database, home: HomeDoc | null) => Promise<T>
): Promise<T> {
  const { url, home } = await openHome(userId)
  return open(url, (database) => work(database, home))
}

/**
 * Keeps the quests in another of someone's databases from now on. `bring`: with everything that is in the one before,
 * which is then taken out of there. Without it, the new one is used with what it has.
 */
export async function moveHome(userId: string, to: string, bring: boolean) {
  const { databases, found } = await locate(userId)
  const next = databases.find(({ id }) => id === to)
  if (!next)
    throw new LearningError(
      "That database is not connected any more. Choose another.",
      404
    )
  const target = openable(next)
  const moves = bring && found && found.address !== next.address
  const all = moves
    ? await open(openable(found).url, (database) =>
        library.takeAll(database, userId)
      )
    : null
  // Without anything to bring, this shows that it can be opened and makes the tables.
  await open<unknown>(target.url, (database) =>
    all
      ? library.putAll(database, userId, all)
      : library.countQuests(database, userId)
  )
  await changeHome(userId, { credentialId: next.id, database: next.address }, [
    "problem",
    "failures",
  ])
  if (moves)
    // Everything is in the new one by now, so it doesn't matter if this fails.
    await open(openable(found).url, (database) =>
      library.dropAll(database, userId)
    ).catch(() => undefined)
}
