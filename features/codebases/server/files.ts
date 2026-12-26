import "server-only"
import type { Database } from "@/features/databases/server/postgres"
import { LearningError } from "@/features/learning/server/errors"
import { cleanText, hashOf, isGoodPath } from "../lib/clean"
import type { Facts } from "../lib/facts"
import { graphOf, type FileIn, type Graph } from "../lib/graph"
import { kindOf } from "../lib/language"
import { factsOf, namesOf } from "../lib/read"
import { PACKED, reasonFor, reasonIn } from "../lib/skip"
import { madeOf, targetOf } from "../lib/targets"
import { wordsIn } from "../lib/words"
import type { SentFile, Stats } from "../types"
import * as library from "./library"

/** Takes in the files of a codebase, and makes the map of them. Code is only ever read as text here: nothing runs it. */

/** What a file can be found by. */
function namesFor(path: string, content: string, facts: Facts): string[] {
  const titles =
    kindOf(path) === "docs"
      ? [...content.matchAll(/^#{1,6}\s+(.+)$/gm)].map(([, title]) => title)
      : []
  return wordsIn(
    [
      path,
      ...namesOf(facts),
      ...facts.routes.map(({ path }) => path),
      ...facts.tables.flatMap(({ name, also = "" }) => [name, also]),
      ...titles,
    ].join("\n"),
    3000
  )
}

/** A file as it is kept. Null: there is nothing in it that could be read. */
function rowOf(path: string, text: string): library.FileRow | null {
  // The browser has done this already. What comes in isn't trusted to be from there.
  const content = cleanText(text).text
  const reason = reasonIn(path, content)
  if (reason === "binary" || reason === "empty") return null
  const facts = factsOf(path, content)
  return {
    path,
    content,
    hash: hashOf(content),
    facts,
    names: namesFor(path, content, facts),
    words: wordsIn(content),
  }
}

/** Keeps files, and gives back the paths of those that were. */
export async function keepFiles(
  database: Database,
  id: string,
  files: SentFile[]
): Promise<string[]> {
  const rows: library.FileRow[] = []
  const kept: string[] = []
  for (const { path, text, piece } of files) {
    const reason = reasonFor(path)
    if (reason === "packed") throw new LearningError(PACKED)
    if (reason === "secret" || reason === "binary" || !isGoodPath(path))
      continue
    if (!piece) {
      const row = rowOf(path, text)
      if (row) rows.push(row)
      continue
    }
    await library.putPiece(database, id, {
      path,
      text: text.replaceAll("\0", ""),
      isFirst: piece.at === 0,
    })
    if (!piece.last) {
      kept.push(path)
      continue
    }
    const [whole] = await library.readFiles(database, id, [path], 100_000_000)
    const row = whole && rowOf(path, whole.content)
    if (row) rows.push(row)
  }
  if (rows.length) await library.putFiles(database, id, rows)
  return [...kept, ...rows.map(({ path }) => path)]
}

/** How much one connection may read before the next one goes on: a bit less than it is cut off at. */
const AT_ONCE = 40_000_000

/** Reads what is known about all files. Files that an older version of the readers read are read again. */
async function allFacts(
  open: <T>(work: (database: Database) => Promise<T>) => Promise<T>,
  id: string
): Promise<FileIn[]> {
  const files: FileIn[] = []
  let after = ""
  for (let isDone = false; !isDone; )
    await open(async (database) => {
      for (let read = 0; read < AT_ONCE && !isDone; ) {
        const most = 300
        const page = await library.readFacts(database, id, { after, most })
        read += JSON.stringify(page).length
        for (const { content, facts, ...file } of page)
          files.push({
            ...file,
            facts: content === null ? facts : factsOf(file.path, content),
          })
        after = page.at(-1)?.path ?? after
        isDone = page.length < most
      }
    })
  return files
}

export function statsOf(graph: Graph): Stats {
  const languages = new Map<string, number>()
  for (const { kind, language, lines } of graph.files)
    if (kind === "code" && language)
      languages.set(language, (languages.get(language) ?? 0) + lines)
  return {
    files: graph.files.length,
    lines: graph.files.reduce((sum, { lines }) => sum + lines, 0),
    languages: [...languages]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([name]) => name),
    about: graph.about,
  }
}

/** Makes the map again, after files were added, changed or taken out. */
export async function makeGraph(
  open: <T>(work: (database: Database) => Promise<T>) => Promise<T>,
  id: string
): Promise<Graph> {
  const graph = graphOf(await allFacts(open, id))
  await open(async (database) => {
    await library.saveGraph(database, id, { graph, stats: statsOf(graph) })
    const gone = (await library.noteTargets(database, id)).filter((key) => {
      const target = targetOf(key)
      return !target || madeOf(graph, target) === null
    })
    if (gone.length) await library.dropNotes(database, id, gone)
  })
  return graph
}
