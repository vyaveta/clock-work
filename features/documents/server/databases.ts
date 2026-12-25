import "server-only"
import {
  databaseOf,
  openable,
  savedDatabases,
  type Opened,
} from "@/features/databases/server/connected"
import {
  PostgresError,
  withPostgres,
  type Database,
} from "@/features/databases/server/postgres"
import { LearningError } from "@/features/learning/server/errors"
import type { LearningFile } from "../types"

/** Opening the database that someone's files are in. */

/** Where a new file goes: the database picked, else the one used last, else the one saved last. */
export async function databaseForNew(
  userId: string,
  wanted: string | null,
  last: Pick<LearningFile, "credentialId" | "database"> | undefined
): Promise<Opened> {
  const connected = await savedDatabases(userId)
  if (!connected.length)
    throw new LearningError(
      "Connect a database first: it is where your files are kept.",
      409
    )
  if (wanted) {
    const picked = connected.find(({ id }) => id === wanted)
    if (!picked)
      throw new LearningError(
        "That database is not connected any more. Choose another.",
        404
      )
    return openable(picked)
  }
  return openable((last && databaseOf(last, connected)) ?? connected[0])
}

/** Which databases these files are in, each with its files. */
export async function databasesFor<
  T extends Pick<LearningFile, "credentialId" | "database">,
>(userId: string, files: T[]): Promise<(Opened & { files: T[] })[]> {
  const connected = await savedDatabases(userId)
  const groups = new Map<string, Opened & { files: T[] }>()
  for (const file of files) {
    const found = databaseOf(file, connected)
    if (!found)
      throw new LearningError(
        `The database with this text, ${file.database}, is not connected any more. Save its connection URL under Credentials again, and everything is back.`,
        409
      )
    const group = groups.get(found.address)
    if (group) group.files.push(file)
    else groups.set(found.address, { ...openable(found), files: [file] })
  }
  return [...groups.values()]
}

/** The tables, or the whole schema, are gone: the database was emptied from outside. */
const isEmptied = ({ code }: PostgresError) =>
  code === "42P01" || code === "3F000"

/** Opens someone's database for a moment. What goes wrong is told in words for them. */
export async function inDatabase<T>(
  url: string,
  work: (database: Database) => Promise<T>
): Promise<T> {
  try {
    return await withPostgres(url, work)
  } catch (error) {
    if (!(error instanceof PostgresError)) throw error
    throw new LearningError(
      isEmptied(error)
        ? "The text of this file is not in your database any more. Remove the file here, and add it again."
        : error.message,
      502
    )
  }
}

/** The same with several open together, for a question about files that are in different ones. */
export const inDatabases = <T>(
  urls: string[],
  work: (databases: Database[]) => Promise<T>
): Promise<T> => {
  const open = (opened: Database[]): Promise<T> =>
    opened.length === urls.length
      ? work(opened)
      : inDatabase(urls[opened.length], (database) =>
          open([...opened, database])
        )
  return open([])
}
