import "server-only"
import { randomUUID } from "node:crypto"
import {
  connectedDatabases,
  databaseOf,
} from "@/features/databases/server/connected"
import { LearningError } from "@/features/learning/server/errors"
import { failureOf, restFor } from "@/features/pika/lib/chain"
import type { Section } from "../lib/document"
import type { Passage } from "../lib/passages"
import { countedPages, filesProblem, pagesProblem } from "../limits"
import {
  ALL_FILES,
  type EmbedProgress,
  type FileSummary,
  type LearningFile,
  type Message,
} from "../types"
import { databaseForNew, databasesFor, inDatabase } from "./databases"
import { embedPassages } from "./embed"
import { embeddersOf } from "./embedders"
import * as library from "./library"
import { fileLimitsOf } from "./limits"
import {
  deleteFiles,
  findFile,
  insertFile,
  listFiles,
  updateFile,
  withoutSections,
} from "./store"

/** Adding files, keeping them, and taking them out again. Asking about them is in ask.ts. */

const notFound = () =>
  new LearningError("That file was not found. It may have been removed.", 404)

/** Longer than this without the rest of its text, and it won't come any more: the page was closed. */
const isAbandoned = ({ status, addedAt }: LearningFile) =>
  status === "adding" && Date.now() - Date.parse(addedAt) > 10 * 60_000

/** Everything the page with the files shows, without going to the person's own database. */
export async function filesOverview(userId: string) {
  const [files, databases, limits] = await Promise.all([
    listFiles(userId),
    connectedDatabases(userId),
    fileLimitsOf(userId),
  ])
  return {
    files: files.map((file) => ({
      ...withoutSections(file),
      connected: databaseOf(file, databases) !== undefined,
      abandoned: isAbandoned(file),
    })),
    databases,
    limits,
    used: files.filter((file) => !isAbandoned(file)).length,
  }
}
export type FilesOverview = Awaited<ReturnType<typeof filesOverview>>

/** One file with its headings, and whether its text can be reached. Null when there is no such file. */
export async function openFile(userId: string, id: string) {
  const [file, databases] = await Promise.all([
    findFile(userId, id),
    connectedDatabases(userId),
  ])
  return (
    file && {
      ...file,
      connected: databaseOf(file, databases) !== undefined,
    }
  )
}

export async function getFile(
  userId: string,
  id: string
): Promise<LearningFile> {
  const file = await findFile(userId, id)
  if (!file) throw notFound()
  return file
}

export type NewFile = Pick<
  LearningFile,
  | "name"
  | "kind"
  | "pages"
  | "guessed"
  | "empty"
  | "size"
  | "characters"
  | "passages"
> & { sections: Section[]; credentialId: string | null }

/** Makes room for a file. Its text follows in parts. */
export async function startFile(
  userId: string,
  input: NewFile
): Promise<LearningFile> {
  const [limits, files] = await Promise.all([
    fileLimitsOf(userId),
    listFiles(userId),
  ])
  const abandoned = files.filter(isAbandoned)
  const problem =
    pagesProblem(countedPages(input.pages, input.characters), limits) ??
    filesProblem(files.length - abandoned.length, limits)
  if (problem) throw new LearningError(problem, 403)

  const opened = await databaseForNew(userId, input.credentialId, files[0])
  const here = abandoned.filter(({ database }) => database === opened.address)
  await inDatabase(opened.url, async (database) => {
    await library.prepare(database)
    for (const { id } of here) await library.dropFile(database, id)
  })
  await deleteFiles(
    userId,
    here.map(({ id }) => id)
  )

  const file: LearningFile = {
    id: randomUUID(),
    name: input.name,
    kind: input.kind,
    pages: input.pages,
    guessed: input.guessed,
    empty: input.empty,
    size: input.size,
    characters: input.characters,
    passages: input.passages,
    sections: input.sections,
    status: "adding",
    embedded: 0,
    embedder: null,
    credentialId: opened.id,
    database: opened.address,
    addedAt: new Date().toISOString(),
  }
  await insertFile(userId, file)
  // Two that were added at the same moment both saw room for one.
  if (limits.files !== null) {
    const all = (await listFiles(userId)).filter((item) => !isAbandoned(item))
    const earlier = all.filter(
      ({ id, addedAt }) =>
        addedAt < file.addedAt || (addedAt === file.addedAt && id < file.id)
    )
    const late = filesProblem(earlier.length, limits)
    if (late) {
      await deleteFiles(userId, [file.id])
      throw new LearningError(late, 403)
    }
  }
  return file
}

/** Table heads are repeated in every passage of a long table, so there can be more text than the file has. */
const mostCharacters = ({ characters }: LearningFile) =>
  characters * 1.6 + 5_000

/** Keeps a part of a file's text. The file can be used once all of it is there. */
export async function addPassages(
  userId: string,
  id: string,
  passages: Passage[]
): Promise<FileSummary> {
  const file = await getFile(userId, id)
  if (file.status === "ready") return withoutSections(file)
  if (
    passages.some(
      ({ position, page }) => position >= file.passages || page > file.pages
    )
  )
    throw new LearningError("That is not a part of this file.")
  const [{ url }] = await databasesFor(userId, [file])
  const kept = await inDatabase(url, async (database) => {
    await library.keepPassages(database, id, passages)
    return library.tally(database, id)
  })
  if (kept.characters > mostCharacters(file)) {
    await removeFile(userId, id, true)
    throw new LearningError("This file has more text than it said.")
  }
  if (kept.passages < file.passages) return withoutSections(file)
  await updateFile(userId, id, { status: "ready" })
  return withoutSections({ ...file, status: "ready" })
}

/** How long one request goes on working out what passages are about. The next request carries on. */
const EMBED_FOR_MS = 25_000
/** A service that takes longer than this to have room again counts as used up. */
const WAIT_MOST_MS = 2 * 60_000

/** Works out what the next passages of a file are about, so they can be found by meaning too. */
export async function embedMore(
  userId: string,
  id: string
): Promise<EmbedProgress> {
  const file = await getFile(userId, id)
  const progress = (more: Partial<EmbedProgress> = {}): EmbedProgress => ({
    embedded: file.embedded,
    passages: file.passages,
    ...more,
  })
  if (file.status !== "ready" || file.embedded >= file.passages)
    return progress()
  const embedders = await embeddersOf(userId)
  // Stays with the one that began. Only later ones in the list take over from it, so they can't pass it back and forth.
  const begun = embedders.findIndex(({ mark }) => mark === file.embedder)
  const usable =
    file.embedded && begun >= 0 ? embedders.slice(begun) : embedders
  if (!usable.length) return progress({ needsKey: true })

  const [{ url }] = await databasesFor(userId, [file])
  return inDatabase(url, async (database) => {
    const until = Date.now() + EMBED_FOR_MS
    let problem = ""
    for (const embedder of usable) {
      if (file.embedder !== embedder.mark) {
        if (file.embedded) await library.dropNumbers(database, id)
        file.embedder = embedder.mark
        file.embedded = 0
      }
      try {
        while (Date.now() < until) {
          const next = await library.withoutNumbers(
            database,
            id,
            embedder.batch
          )
          if (next.length) {
            const vectors = await embedPassages(
              embedder.id,
              embedder.key,
              file.name,
              next
            )
            await library.keepNumbers(
              database,
              id,
              next.map(({ position }, index) => ({
                position,
                vector: vectors[index],
              }))
            )
          }
          // Counted, not added up: another tab can be at it as well.
          file.embedded = (await library.tally(database, id)).embedded
          await updateFile(userId, id, {
            embedded: file.embedded,
            embedder: file.embedder,
          })
          if (next.length < embedder.batch) return progress()
        }
        return progress()
      } catch (error) {
        if (error instanceof LearningError) throw error
        const failure = failureOf(error)
        const back = restFor(failure)?.getTime()
        const wait = back ? back - Date.now() : 0
        if (failure.reason === "busy" && wait > 0 && wait <= WAIT_MOST_MS)
          return progress({ wait: Math.ceil(wait / 1000) })
        problem ||= failure.message
      }
    }
    return progress({ problem })
  })
}

/** Takes a file out of the person's database, and then out of the list. `anyway`: also when that database is gone. */
export async function removeFile(
  userId: string,
  id: string,
  anyway: boolean
): Promise<void> {
  const file = await findFile(userId, id)
  if (!file) return
  try {
    const [{ url }] = await databasesFor(userId, [file])
    await inDatabase(url, (database) => library.dropFile(database, id))
  } catch (error) {
    if (!anyway) throw error
  }
  await deleteFiles(userId, [id])
}

/** What a conversation is kept under. The one about all files is per account: two can share a database. */
export const conversationId = (userId: string, file: string) =>
  file === ALL_FILES ? `${ALL_FILES}-${userId}` : file

/** The files a conversation is about, the newest first. */
export async function filesOf(
  userId: string,
  file: string
): Promise<LearningFile[]> {
  if (file !== ALL_FILES) {
    const found = await getFile(userId, file)
    if (found.status !== "ready")
      throw new LearningError(
        "This file has not arrived completely. Remove it, and add it again.",
        409
      )
    return [found]
  }
  const files = (await listFiles(userId)).filter(
    ({ status }) => status === "ready"
  )
  if (!files.length) throw new LearningError("Add a file first.", 404)
  return files
}

/** As far back as a conversation is shown. */
const SHOWN = 100

/** What was said about a file so far. */
export async function readConversation(
  userId: string,
  file: string
): Promise<Message[]> {
  // The one about all files is where the newest of them is.
  const [first] = await filesOf(userId, file)
  const [{ url }] = await databasesFor(userId, [first])
  return inDatabase(url, (database) =>
    library.conversationOf(database, conversationId(userId, file), SHOWN)
  )
}

export async function clearConversation(userId: string, file: string) {
  const [first] = await filesOf(userId, file)
  const [{ url }] = await databasesFor(userId, [first])
  await inDatabase(url, (database) =>
    library.dropConversation(database, conversationId(userId, file))
  )
}
