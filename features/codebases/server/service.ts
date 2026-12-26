import "server-only"
import { randomUUID } from "node:crypto"
import type { Database } from "@/features/databases/server/postgres"
import { LearningError } from "@/features/learning/server/errors"
import { VERSION } from "../lib/graph"
import type { Code, Codebase, Listed, SentFile } from "../types"
import { keepFiles, makeGraph } from "./files"
import { atHome, changeHome } from "./home"
import * as library from "./library"

/** What the page of the codebases can ask for. Everything goes to the person's own database. */

export const notFound = () =>
  new LearningError(
    "That codebase was not found. It may have been deleted.",
    404
  )

/** Runs `work` in the database with someone's codebases, when this one is theirs. */
export const atTheirs = <T>(
  userId: string,
  id: string,
  work: (database: Database) => Promise<T>
) =>
  atHome(userId, async (database) => {
    if (!(await library.isTheirs(database, userId, id))) throw notFound()
    return work(database)
  })

export const listCodebases = async (
  userId: string
): Promise<{ codebases: Listed[] }> => ({
  codebases: await atHome(
    userId,
    (database) => library.listAll(database, userId),
    (all) => all.length > 0
  ),
})

export async function createCodebase(userId: string, name: string) {
  const id = randomUUID()
  await atHome(
    userId,
    (database) => library.insert(database, userId, { id, name }),
    () => true
  )
  return { id }
}

export const addFiles = async (
  userId: string,
  { id, files }: { id: string; files: SentFile[] }
) => ({
  kept: await atTheirs(userId, id, (database) =>
    keepFiles(database, id, files)
  ),
})

/** What there is of each file already: an upload that stopped goes on from there. */
export const listHashes = async (userId: string, id: string) => ({
  files: await atTheirs(userId, id, (database) =>
    library.hashesOf(database, id)
  ),
})

/** Everything was sent: the map is made. `gone` are files that aren't in the codebase any more. */
export async function finishCodebase(
  userId: string,
  { id, gone }: { id: string; gone: string[] }
) {
  await atTheirs(userId, id, (database) =>
    library.dropFiles(database, id, gone)
  )
  await makeGraph((work) => atHome(userId, work), id)
  return openCodebase(userId, id)
}

export async function openCodebase(
  userId: string,
  id: string
): Promise<Codebase> {
  const read = () =>
    atHome(userId, (database) => library.open(database, userId, id))
  let found = await read()
  // One that was mapped by an older version is mapped again.
  if (found?.graph && found.graph.version !== VERSION) {
    await makeGraph((work) => atHome(userId, work), id)
    found = await read()
  }
  if (!found) throw notFound()
  return { id, ...found }
}

export async function renameCodebase(
  userId: string,
  { id, name }: { id: string; name: string }
) {
  const isDone = await atHome(userId, (database) =>
    library.rename(database, userId, { id, name })
  )
  if (!isDone) throw notFound()
  return { name }
}

export async function removeCodebase(userId: string, id: string) {
  await atHome(userId, (database) => library.drop(database, userId, id))
  return { id }
}

/** Lines of a file that are shown at once. */
const SHOWN = 3000
const SHOWN_LENGTH = 600_000

/** The code of a file, around a line when it is very long. */
export async function readCode(
  userId: string,
  { id, path, line = 1 }: { id: string; path: string; line?: number }
): Promise<Code> {
  const found = await atHome(userId, (database) =>
    library.readFile(database, userId, { id, path })
  )
  if (!found)
    throw new LearningError("That file is not in the codebase any more.", 404)
  const all = found.content.split("\n")
  const from =
    all.length <= SHOWN
      ? 0
      : Math.max(0, Math.min(line - 1 - SHOWN / 3, all.length - SHOWN))
  return {
    path,
    text: all
      .slice(Math.floor(from), Math.floor(from) + SHOWN)
      .join("\n")
      .slice(0, SHOWN_LENGTH)
      .toWellFormed(),
    from: Math.floor(from) + 1,
    lines: found.lines,
    facts: found.facts,
  }
}

export const clearTalk = async (userId: string, id: string) => {
  await atTheirs(userId, id, (database) => library.dropTalk(database, id))
  return {}
}

export const changeDatabase = async (userId: string, to: string) => {
  await changeHome(userId, to)
  return listCodebases(userId)
}
