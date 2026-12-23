/** The part of a passage that fits a question best, for when there is no AI to read the passage and tell it. */
import { finderOf, subjectOf, wordsIn } from "./question"

export type Excerpt = {
  text: string
  /** The passage has more before it, or after it. */
  before: boolean
  after: boolean
}

type Piece = { from: number; to: number }

/** Where the sentences and the lines of a text begin and end. */
function piecesOf(text: string): Piece[] {
  const pieces: Piece[] = []
  let from = 0
  const between = /(?<=[.!?…]["”’)\]]?)\s+|\s*\n\s*|(?<=[。！？])/gu
  for (const gap of text.matchAll(between)) {
    if (gap.index > from) pieces.push({ from, to: gap.index })
    from = gap.index + gap[0].length
  }
  if (from < text.length) pieces.push({ from, to: text.length })
  return pieces
}

/** A cut goes between two words, unless there is no gap anywhere near. */
function cutAt(text: string, at: number, step: 1 | -1): number {
  for (let place = at; Math.abs(place - at) < 40; place += step) {
    if (place <= 0 || place >= text.length)
      return Math.max(0, Math.min(text.length, place))
    if (/\s/.test(text[place])) return step > 0 ? place + 1 : place
  }
  return at
}

/** A heading or a row of a table only names a thing. A sentence says something about it. */
const SAYS = /[.!?…。！？]["”’)\]⁰¹²³⁴⁵⁶⁷⁸⁹]*$/

export function fitting(text: string, question: string, room: number): Excerpt {
  const as = (from: number, to: number): Excerpt => ({
    text: text.slice(from, to).trim(),
    before: from > 0,
    after: to < text.length,
  })
  if (text.length <= room) return as(0, text.length)

  const pieces = piecesOf(text)
  const finders = subjectOf(question).map(finderOf)
  const hits = pieces.map(({ from, to }) => {
    const said = text.slice(from, to).toLowerCase()
    const words = wordsIn(said)
    return finders.flatMap((finds, index) =>
      finds(words, said) >= 0 ? [index] : []
    )
  })
  /** A word that is in every sentence says little about any of them. */
  const weights = finders.map((_, word) => {
    const count = hits.filter((found) => found.includes(word)).length
    return count && 1 / count
  })
  const says = pieces.map(({ from, to }) =>
    to - from > 80 || SAYS.test(text.slice(from, to)) ? 1 : 0.5
  )

  // It starts with a piece that has one of the words, where the most of them follow, and soon.
  let best: { from: number; last: number; score: number } | null = null
  for (const [from, found] of hits.entries()) {
    if (!found.length) continue
    const start = pieces[from].from
    const values = finders.map(() => 0)
    let last = from
    for (let at = from; at < pieces.length; at++) {
      if (at > from && pieces[at].to - start > room) break
      last = at
      const near = 1 - (pieces[at].from - start) / room / 2
      for (const word of hits[at])
        values[word] = Math.max(values[word], says[at] * near)
    }
    const score = values.reduce(
      (sum, value, word) => sum + value * weights[word],
      0
    )
    if (!best || score > best.score) best = { from, last, score }
  }
  if (!best) return as(0, cutAt(text, room, -1))

  const { from, to } = pieces[best.from]
  // One long sentence, or a table: what stands around the word.
  if (to - from > room) {
    const said = text.slice(from, to).toLowerCase()
    const places = finders
      .map((finds) => finds(wordsIn(said), said))
      .filter((place) => place >= 0)
    const start = Math.max(
      from,
      Math.min(from + Math.min(...places) - Math.floor(room / 4), to - room)
    )
    const begin = start > from ? cutAt(text, start, 1) : from
    return as(begin, cutAt(text, Math.min(to, begin + room), -1))
  }
  // The last thing in a passage says little without what is right before it.
  const before = pieces[best.from - 1]
  const isLast = best.from === pieces.length - 1
  return as(
    isLast && before && to - before.from <= room ? before.from : from,
    pieces[best.last].to
  )
}

/** A text in pieces, where the words that a question is about are apart from the rest. */
export function markWords(
  text: string,
  question: string
): { text: string; asked: boolean }[] {
  const finders = subjectOf(question).map(finderOf)
  const parts: { text: string; asked: boolean }[] = []
  let last = 0
  for (const { index, 0: word } of text.matchAll(/[\p{L}\p{N}]+/gu)) {
    const said = word.toLowerCase()
    if (!finders.some((finds) => finds(wordsIn(said), said) === 0)) continue
    if (index > last)
      parts.push({ text: text.slice(last, index), asked: false })
    parts.push({ text: word, asked: true })
    last = index + word.length
  }
  if (last < text.length) parts.push({ text: text.slice(last), asked: false })
  return parts
}

/** A passage in pieces, where the sentence that something in an answer was taken from is apart from the rest. */
export function markSource(
  text: string,
  said: string
): { text: string; asked: boolean }[] {
  const finders = subjectOf(said).map(finderOf)
  const pieces = piecesOf(text)
  const hits = pieces.map(({ from, to }) => {
    const piece = text.slice(from, to).toLowerCase()
    const words = wordsIn(piece)
    return finders.map((finds) => finds(words, piece) >= 0)
  })
  // A word that is in every sentence says little about any of them.
  const weights = finders.map((_, word) => {
    const count = hits.filter((found) => found[word]).length
    return count && 1 / count
  })
  const scores = hits.map((found) =>
    weights.reduce((sum, weight, word) => sum + (found[word] ? weight : 0), 0)
  )
  const best = scores.indexOf(Math.max(0, ...scores))
  // One word of many in common is chance.
  const same = hits[best]?.filter(Boolean).length ?? 0
  if (pieces.length < 2 || same < Math.min(2, finders.length) || !same)
    return [{ text, asked: false }]
  const { from, to } = pieces[best]
  return [
    { text: text.slice(0, from), asked: false },
    { text: text.slice(from, to), asked: true },
    { text: text.slice(to), asked: false },
  ].filter(({ text }) => text)
}

export const excerptText = ({ text, before, after }: Excerpt) =>
  `${before ? "… " : ""}${text}${after ? " …" : ""}`
