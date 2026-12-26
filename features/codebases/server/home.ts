import "server-only"
import {
  homeIn,
  openable,
  savedDatabases,
  type Connected,
} from "@/features/databases/server/connected"
import {
  PostgresError,
  withPostgres,
  type Database,
} from "@/features/databases/server/postgres"
import { LearningError } from "@/features/learning/server/errors"
import { getMongoDatabase } from "@/lib/mongodb"
import * as library from "./library"

/**
 * Where someone's codebases are. Their code, its map, what was explained and what was asked are only in a database of
 * their own, which they connect with its URL. The app remembers which one that is, and nothing else.
 */

type HomeDoc = {
  /** The person's id. */
  _id: string
  /** The database, by the credential it was saved in and by its address. */
  credentialId?: string
  database?: string
  updatedAt: Date
}

const homes = async () =>
  (await getMongoDatabase()).collection<HomeDoc>("learning_codebases")

const remember = async (
  userId: string,
  { id, address }: Pick<Connected, "id" | "address">
) =>
  (await homes()).updateOne(
    { _id: userId },
    { $set: { credentialId: id, database: address, updatedAt: new Date() } },
    { upsert: true }
  )

async function locate(userId: string) {
  const [kept, databases] = await Promise.all([
    homes().then((all) => all.findOne({ _id: userId })),
    savedDatabases(userId),
  ])
  return { kept, databases, ...homeIn(kept, databases) }
}

/** What the page has to know before any database is opened. */
export async function placeOf(userId: string) {
  const { kept, databases, home } = await locate(userId)
  return {
    place: home,
    /** Whether there is anything in it: they have added code to it, or chose it for that. */
    isUsed: kept?.database !== undefined,
    databases: databases.map(
      ({ id, name, address }): Connected => ({ id, name, address })
    ),
  }
}

const PROBLEMS = {
  none: "Connect a database first: it is where your code is kept.",
  choose: "Choose which of your databases your codebases go in.",
  lost: "The database with your codebases is not connected any more. Save its connection URL under Credentials again, and everything is back.",
}

/** There is no database to open, and trying again won't help. */
export const NOT_CONNECTED = 424

/**
 * Runs `work` in the database with someone's codebases. `isIn`: whether something of theirs is in there afterwards. From
 * then on it is remembered, and another database that they connect doesn't take its place.
 */
export async function atHome<T>(
  userId: string,
  work: (database: Database) => Promise<T>,
  isIn: (done: T) => boolean = () => false
): Promise<T> {
  const { kept, found, home } = await locate(userId)
  if (!found || home.kind !== "ready")
    throw new LearningError(
      PROBLEMS[home.kind === "ready" ? "none" : home.kind],
      NOT_CONNECTED
    )
  const { url } = openable(found)
  const done = await open(url, work)
  if (
    kept?.database !== undefined
      ? kept.credentialId !== found.id || kept.database !== found.address
      : isIn(done)
  )
    await remember(userId, found)
  return done
}

/** Opens a database for a moment. What goes wrong is told in words for the person it belongs to. */
async function open<T>(url: string, work: (database: Database) => Promise<T>) {
  try {
    return await withPostgres(url, (database) =>
      library.withTables(database, work)
    )
  } catch (error) {
    throw error instanceof PostgresError
      ? new LearningError(error.message, error.kind === "full" ? 507 : 502)
      : error
  }
}

/** Uses another of someone's databases from now on, with what is in there. What is in the one before stays in it. */
export async function changeHome(userId: string, to: string) {
  const { databases } = await locate(userId)
  const next = databases.find(({ id }) => id === to)
  if (!next)
    throw new LearningError(
      "That database is not connected any more. Choose another.",
      404
    )
  // Shows that it can be opened, before anything depends on it.
  await open(openable(next).url, (database) => library.count(database, userId))
  await remember(userId, next)
}
