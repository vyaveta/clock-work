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
import { afterResponse } from "@/features/notifications/server/after"
import { sendPushToUser } from "@/features/notifications/server/push"
import { getMongoDatabase } from "@/lib/mongodb"
import { KEEPER_PAGE, LIMITS } from "../options"
import type {
  LockedEntry,
  Locks,
  Opening,
  QuestionsSetup,
  Vault,
} from "../types"
import * as library from "./library"
import * as questions from "./questions"

/** What the server does for Secret Keeper: it carries what is locked, and never has what opens it. */

type HomeDoc = {
  /** The person's id. */
  _id: string
  credentialId: string
  database: string
  updatedAt: Date
}
const homes = async () =>
  (await getMongoDatabase()).collection<HomeDoc>("secret_keeper")

const locate = async (userId: string) => {
  const [kept, databases] = await Promise.all([
    homes().then((all) => all.findOne({ _id: userId })),
    savedDatabases(userId),
  ])
  return { kept, databases, ...homeIn(kept, databases) }
}

/** What the page has to know before any database is opened. */
export async function keeperOverview(userId: string) {
  const { kept, databases, home } = await locate(userId)
  return {
    place: home,
    /** Whether the page was ever opened with a database. */
    isUsed: kept !== null,
    databases: databases.map(({ id, name, address }) => ({
      id,
      name,
      address,
    })),
  }
}
export type KeeperOverview = Awaited<ReturnType<typeof keeperOverview>>

const keepPlace = async (
  userId: string,
  { id, address }: { id: string; address: string }
) =>
  (await homes()).updateOne(
    { _id: userId },
    { $set: { credentialId: id, database: address, updatedAt: new Date() } },
    { upsert: true }
  )

/** The page asks for a database then. */
const NOT_CONNECTED = 424

/** Runs `work` in the database with someone's vault. */
async function atHome<T>(
  userId: string,
  work: (database: Database) => Promise<T>
): Promise<T> {
  const { kept, found } = await locate(userId)
  if (!found)
    throw new LearningError(
      "The database with your vault is not connected. Save its connection URL under Credentials, and everything is back.",
      NOT_CONNECTED
    )
  const { url, id, address } = openable(found)
  try {
    const done = await withPostgres(url, (database) =>
      library.withTables(database, work)
    )
    if (kept?.credentialId !== id || kept.database !== address)
      await keepPlace(userId, { id, address })
    return done
  } catch (error) {
    throw error instanceof PostgresError
      ? new LearningError(error.message, 502)
      : error
  }
}

/** Keeps the vault in this one of someone's databases, or opens the one that is in there. */
export async function chooseDatabase(userId: string, to: string) {
  const { databases } = await locate(userId)
  const next = databases.find(({ id }) => id === to)
  if (!next)
    throw new LearningError(
      "That database is not connected any more. Choose another.",
      404
    )
  await keepPlace(userId, next)
  return { done: true }
}

/** Everything of someone's vault, as it is: locked. */
export async function open(userId: string): Promise<Opening> {
  const [{ vault, entries }, attempts] = await Promise.all([
    atHome(userId, (database) => library.readVault(database, userId)),
    questions.attemptsOf(userId),
  ])
  return { vault, entries, attempts: vault && attempts }
}

const ALREADY =
  "You have a vault already, maybe made in another tab. Reload the page to open it."

export async function create(
  userId: string,
  {
    vault,
    opened,
    setup,
  }: { vault: Vault; opened: string; setup: QuestionsSetup }
) {
  // First the app's half, as a vault with questions that can't be answered is worse than a half without a vault.
  await questions.keepQuestions(userId, setup)
  const made = await atHome(userId, (database) =>
    library.insertVault(database, userId, vault, questions.hashOf(opened))
  )
  if (!made) throw new LearningError(ALREADY, 409)
  await questions.forgetOthers(userId, setup.id)
  return { done: true }
}

/** Puts other locks on the same key: a new master password, other questions, another recovery key. */
export async function relock(
  userId: string,
  {
    vault,
    opened,
    locks,
    setup,
  }: {
    vault: string
    opened: string
    locks: Partial<Locks>
    setup?: QuestionsSetup
  }
) {
  if (setup) await questions.keepQuestions(userId, setup)
  const changed = await atHome(userId, (database) =>
    library.changeLocks(
      database,
      userId,
      vault,
      questions.hashOf(opened),
      locks
    )
  )
  if (!changed)
    throw new LearningError(
      "Your vault was changed somewhere else. Reload the page and open it again.",
      409
    )
  if (setup) await questions.forgetOthers(userId, setup.id)
  return { done: true }
}

export const asked = (userId: string, id: string) =>
  questions.askedOf(userId, id)

/** The app's half of the key for the right answers. Their devices hear about it, in case it was someone else. */
export async function answer(userId: string, id: string, proof: string) {
  const result = await questions.answer(userId, id, proof)
  await afterResponse(
    () =>
      sendPushToUser(userId, {
        title: "Secret Keeper was opened with your three questions",
        body: "If this wasn't you, change your account password and your questions now.",
        url: KEEPER_PAGE,
        tag: "secret-keeper",
      }),
    "Secret Keeper"
  )
  return result
}

export async function seen(userId: string) {
  await questions.attemptsSeen(userId)
  return { done: true }
}

export async function put(userId: string, vault: string, entry: LockedEntry) {
  const result = await atHome(userId, (database) =>
    library.putEntry(database, userId, vault, entry)
  )
  if (result === "full")
    throw new LearningError(
      `You can keep up to ${LIMITS.entries} things. Delete some you don't need.`,
      403
    )
  if (result === "changed")
    throw new LearningError(
      "This was changed somewhere else. Lock the vault and open it again to see it.",
      409
    )
  return { done: true }
}

export async function remove(userId: string, id: string, version: number) {
  const gone = await atHome(userId, (database) =>
    library.removeEntry(database, userId, id, version)
  )
  if (!gone)
    throw new LearningError(
      "This was changed somewhere else. Lock the vault and open it again to see it.",
      409
    )
  return { done: true }
}

/** Deletes the vault and everything in it, for who has nothing left to open it with. */
export async function erase(userId: string) {
  await atHome(userId, (database) => library.removeVault(database, userId))
  await questions.forgetOthers(userId, null)
  return { done: true }
}
