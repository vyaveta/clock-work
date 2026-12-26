/** Finds the files, and the pieces of them, that a question is about. Pure. */
import type { Graph } from "./graph"
import { kindOf, nameOf, type Kind } from "./language"
import type { Piece, Scored, Whole } from "./pieces"
import { piecesOf } from "./pieces"
import { wordsIn, type Term } from "./words"

/** A file with some of the words: those that something in it is called, and all that are in it. */
export type Hit = { path: string; named: string[]; said: string[] }

/** What kind of file the answer is probably in. */
const KINDS: Record<Kind, number> = {
  code: 1,
  docs: 0.8,
  settings: 0.6,
  test: 0.35,
  style: 0.3,
  data: 0.25,
}

/** How much it says when a word is in a file: next to nothing when it is in most of them. */
const rarity = (count: number, total: number) =>
  Math.log(1 + (total - count + 0.5) / (count + 0.5))

export type Weights = Map<string, number>

/** What each word of a question counts, given how many files have it. */
export function weigh(terms: Term[], hits: Hit[], total: number): Weights {
  return new Map(
    terms.map(({ word, weight }) => {
      const count = hits.filter(
        ({ named, said }) => said.includes(word) || named.includes(word)
      ).length
      return [word, count ? weight * rarity(count, Math.max(total, count)) : 0]
    })
  )
}

const sumOf = (words: string[], weights: Weights) =>
  words.reduce((sum, word) => sum + (weights.get(word) ?? 0), 0)

export type Ranked = { path: string; score: number }

/**
 * The files that fit best, best first. `sure` are those that are meant for certain, because they were named, and `near`
 * those the person is looking at.
 */
export function rankFiles(
  hits: Hit[],
  weights: Weights,
  {
    sure = new Set(),
    near = new Set(),
  }: { sure?: Set<string>; near?: Set<string> } = {}
): Ranked[] {
  const all = [...weights.values()].reduce((sum, weight) => sum + weight, 0)
  const ranked = hits.map(({ path, named, said }) => {
    const words = new Set([...named, ...said])
    // Two of the words together say more than one of them twice.
    const covered = all ? sumOf([...words], weights) / all : 0
    const score =
      (sumOf([...words], weights) + 2 * sumOf(named, weights)) *
      (0.5 + covered) *
      KINDS[kindOf(path)]
    return { path, score }
  })
  const best = Math.max(1, ...ranked.map(({ score }) => score))
  const known = new Set(hits.map(({ path }) => path))
  return [
    ...ranked,
    ...[...new Set([...sure, ...near])]
      .filter((path) => !known.has(path))
      .map((path) => ({ path, score: 0 })),
  ]
    .map(({ path, score }) => ({
      path,
      score:
        score * (near.has(path) ? 1.5 : 1) +
        (sure.has(path) ? best * 2 : near.has(path) ? best * 0.3 : 0),
    }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || (a.path < b.path ? -1 : 1))
}

/** The requests that a question is about, by what they are called and what happens then: places in the graph's list. */
export function rankRequests(
  graph: Pick<Graph, "requests">,
  weights: Weights,
  most: number
): number[] {
  return graph.requests
    .map(({ path, steps }, index) => {
      const own = sumOf(wordsIn(path), weights)
      const then = sumOf(
        wordsIn(steps.map(({ name }) => name).join(" ")),
        weights
      )
      return { index, score: own * 2 + then }
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, most)
    .map(({ index }) => index)
}

/** The pieces of the best files, with how well each one fits. */
export function rankPieces(
  files: Whole[],
  ranked: Ranked[],
  weights: Weights
): Scored[] {
  const scores = new Map(ranked.map(({ path, score }) => [path, score]))
  const best = ranked[0]?.score || 1
  return files.flatMap((file) => {
    const own = (scores.get(file.path) ?? 0) / best
    const inPath = new Set(wordsIn(nameOf(file.path)))
    return piecesOf(file).map((piece) => {
      const named = sumOf(wordsIn(piece.name), weights)
      const said = sumOf(
        wordsIn(piece.text).filter((word) => !inPath.has(word)),
        weights
      )
      return { piece, score: (named * 3 + said) * (0.4 + own) + own * 0.5 }
    })
  })
}

/** Files that say the most about the whole: the readme, and the code that everything else leans on. */
export function centralFiles(graph: Graph, most: number): string[] {
  const readme = graph.files
    .filter(({ path }) => /(?:^|\/)readme(?:\.[a-z]+)?$/i.test(path))
    .sort((a, b) => a.path.split("/").length - b.path.split("/").length)
    .slice(0, 1)
  const weight = new Map<number, number>()
  for (const [from, to, count] of graph.links) {
    weight.set(to, (weight.get(to) ?? 0) + count)
    weight.set(from, (weight.get(from) ?? 0) + count * 0.6)
  }
  const code = graph.files
    .map((file, index) => ({ file, weight: weight.get(index) ?? 0 }))
    .filter(({ file }) => file.kind === "code")
    .sort((a, b) => b.weight - a.weight || b.file.lines - a.file.lines)
    .slice(0, most)
  return [...readme, ...code.map(({ file }) => file)]
    .slice(0, most)
    .map(({ path }) => path)
}

/** One line about a piece, for when no AI can say it better. */
export const nameOfPiece = ({ name, path }: Piece) => name || nameOf(path)
