import "server-only"
import type { Database } from "@/features/databases/server/postgres"
import {
  centralFiles,
  nameOfPiece,
  rankFiles,
  rankPieces,
  rankRequests,
  weigh,
} from "../lib/find"
import type { Graph } from "../lib/graph"
import { filesIn, mainFiles } from "../lib/parts"
import type { Scored, Whole } from "../lib/pieces"
import { refFinder } from "../lib/refs"
import { requestName, targetOf } from "../lib/targets"
import { termsOf, type Term } from "../lib/words"
import * as library from "./library"

/** Finds the pieces of someone's code that a question is about, by its words. */

/** Files that are read for a question, and how much of each. */
const MOST_FILES = 14
const MOST_READ = 200_000
/** The files of what is open on the page, and what to call it. */
export function opened(
  graph: Graph,
  key: string | null
): { files: string[]; called: string | null } {
  const target = key ? targetOf(key) : null
  const pathsOf = (files: number[]) =>
    files.map((file) => graph.files[file].path)
  const nothing = { files: [], called: null }
  if (!target) return nothing
  switch (target.kind) {
    case "part": {
      const files = mainFiles(graph, { files: filesIn(graph, target.id) }, 5)
      return files.length
        ? { files: pathsOf(files), called: `the box ${target.id}` }
        : nothing
    }
    case "item":
      return {
        files: [target.path],
        called: `${target.name} in ${target.path}`,
      }
    case "request": {
      const request = graph.requests.find(
        (one) => requestName(one) === target.name
      )
      const steps = request?.steps.flatMap(({ file }) => file ?? []) ?? []
      return request
        ? {
            files: pathsOf([...new Set([request.file, ...steps])]).slice(0, 5),
            called: `the request ${target.name}`,
          }
        : nothing
    }
    case "table": {
      const table = graph.tables.findIndex(({ name }) => name === target.name)
      return table < 0
        ? nothing
        : {
            files: pathsOf([graph.tables[table].file]),
            called: `the table ${target.name}`,
          }
    }
    case "box":
    case "overview":
      return nothing
  }
}

type Found = {
  /** Pieces of code, with how well each one fits. */
  scored: Scored[]
  files: Whole[]
  /** Requests that have to do with it, by their places in the graph. */
  requests: number[]
  /** Next to nothing fits, so other words may find more. */
  isWeak: boolean
}

/** Looks for the pieces of code that a question is about. */
export async function look(
  database: Database,
  id: string,
  graph: Graph,
  {
    question,
    before = "",
    near = [],
  }: { question: string; before?: string; near?: string[] }
): Promise<Found> {
  const terms = new Map<string, number>()
  const add = (list: Term[], factor: number) => {
    for (const { word, weight } of list)
      terms.set(word, Math.max(terms.get(word) ?? 0, weight * factor))
  }
  add(termsOf(question), 1)
  const own = [...terms.values()].filter((weight) => weight >= 1).length
  // "And where is that saved?" is about what was asked before it.
  if (own < 3) add(termsOf(before), 0.4)

  const list = [...terms].map(([word, weight]) => ({ word, weight }))
  const hits = list.length
    ? await library.findFiles(
        database,
        id,
        list.map(({ word }) => word)
      )
    : []
  const weights = weigh(list, hits, graph.files.length)
  const { refs } = refFinder(graph.files)(question)
  const sure = new Set(refs.map(({ path }) => path))
  const requests = rankRequests(graph, weights, 5)
  // What the best of them sets off belongs to the answer too, whatever its functions are called.
  const steps = requests
    .slice(0, 2)
    .flatMap((index) => graph.requests[index].steps)
    .flatMap(({ kind, file }) =>
      kind === "item" && file !== undefined ? [graph.files[file].path] : []
    )
  const ranked = rankFiles(hits, weights, {
    sure,
    near: new Set([...near, ...steps]),
  })
  const isMain = (words: string[]) =>
    words.some((word) => (terms.get(word) ?? 0) >= 1)
  const isWeak =
    own > 0 &&
    !sure.size &&
    !hits.some(
      ({ named, said }) =>
        isMain(named) || said.filter((word) => isMain([word])).length > 1
    )
  // Nothing in particular: the files that say the most about the whole.
  if (!ranked.length)
    ranked.push(
      ...centralFiles(graph, 8).map((path, place) => ({
        path,
        score: 1 / (place + 1),
      }))
    )
  const best = ranked.slice(0, MOST_FILES)
  const files = await library.readFiles(
    database,
    id,
    best.map(({ path }) => path),
    MOST_READ
  )
  return {
    scored: rankPieces(files, best, weights),
    files,
    requests,
    isWeak,
  }
}

/** The places that fit best, for when no AI can put them in words. */
export function placesText({ scored, files }: Pick<Found, "scored" | "files">) {
  const facts = new Map(files.map(({ path, facts }) => [path, facts]))
  return [...scored]
    .sort((a, b) => b.score - a.score)
    .filter(({ piece }) => piece.name)
    .slice(0, 6)
    .map(({ piece }) => {
      const { path, from, to } = piece
      const items = facts.get(path)?.items ?? []
      const about = items.find(({ name }) => name === piece.name)?.about
      return `- **${nameOfPiece(piece)}** [${path}:${from}-${to}]${about ? ` ${about}` : ""}`
    })
    .join("\n")
}
