/** Cuts files into pieces that make sense on their own: a function, a method, a chapter of a readme. Pure. */
import type { Facts } from "./facts"
import { START } from "./facts"
import { kindOf } from "./language"

export type Whole = { path: string; content: string; facts: Facts }

export type Piece = {
  path: string
  /** Its lines, counted from 1. Both are in it. */
  from: number
  to: number
  /** What it is called: "signIn", "Users.find", "How to install". Empty for what is in between. */
  name: string
  text: string
}

/** A piece longer than this is cut up further. */
const LONG = { lines: 90, text: 5000 }
/** Neighbours this small are one piece. */
const SMALL = 10

/** A line above a function that belongs to it: a comment, or a decorator. */
const BELONGS = /^\s*(?:\/\/|\/?\*|#(?!include|define|if|endif)|--|@|\[\w)/

type Cut = {
  line: number
  end: number
  name: string
  /** It is what is left of something this long, like of a class without its methods. */
  of?: number
}

/** Where the parts of a file start and end, in order, and none inside of another. */
function cutsOf(path: string, lines: string[], facts: Facts): Cut[] {
  if (kindOf(path) === "docs") {
    const cuts: Cut[] = []
    let isCode = false
    for (const [index, line] of lines.entries()) {
      if (/^\s*(?:```|~~~)/.test(line)) isCode = !isCode
      const [, title] = (!isCode && /^#{1,4}\s+(.+?)\s*#*$/.exec(line)) || []
      if (!title) continue
      if (cuts.length) cuts.at(-1)!.end = index
      cuts.push({ line: index + 1, end: lines.length, name: title })
    }
    return cuts
  }
  const all: Cut[] = [
    ...facts.items.map(({ line, end, name }) => ({
      line,
      end,
      name: name === START ? "" : name,
    })),
    ...facts.tables.map(({ line, name }, index) => ({
      line,
      end: (facts.tables[index + 1]?.line ?? lines.length + 1) - 1,
      name,
    })),
  ]
    .filter(({ line, end }) => line >= 1 && end >= line && end <= lines.length)
    .sort((a, b) => a.line - b.line || b.end - a.end)
  const cuts: Cut[] = []
  for (const cut of all) {
    const last = cuts.at(-1)
    if (!last || cut.line > last.end) {
      cuts.push({ ...cut })
      continue
    }
    // Something inside of another: the methods of a class are pieces, but only when the class is a long one.
    const { end, of = end - last.line } = last
    const isFirst = cut.line === last.line
    if ((isFirst && !last.of) || cut.end > end || of < 40) continue
    if (isFirst) cuts.pop()
    else last.end = cut.line - 1
    cuts.push({ ...cut })
    // What comes after it still belongs to the outer one.
    if (end > cut.end)
      cuts.push({ line: cut.end + 1, end, name: last.name, of })
  }
  return cuts
}

/** Ends a piece where the code takes a breath, if it does so near the end. */
function breakIn(lines: string[], from: number, to: number): number {
  let length = 0
  let last = from
  for (last = from; last <= to; last++) {
    length += lines[last - 1].length + 1
    if (last - from + 1 >= LONG.lines || length > LONG.text) break
  }
  if (last >= to) return to
  for (let line = last; line > from + (last - from) / 2; line--)
    if (!lines[line - 1].trim()) return line
  return Math.max(from, last)
}

export function piecesOf({ path, content, facts }: Whole): Piece[] {
  const lines = content.split("\n")
  if (lines.at(-1) === "") lines.pop()
  const blocks: Cut[] = []
  let next = 1
  for (const { line, end, name } of cutsOf(path, lines, facts)) {
    let start = Math.max(line, next)
    while (start > next && BELONGS.test(lines[start - 2])) start--
    if (start > next) blocks.push({ line: next, end: start - 1, name: "" })
    if (end >= start) blocks.push({ line: start, end, name })
    next = Math.max(next, end + 1)
  }
  if (next <= lines.length)
    blocks.push({ line: next, end: lines.length, name: "" })

  /** Small ones go together: thirty lines with a value each are one thing. */
  const joined: (Cut & { isSmall: boolean })[] = []
  for (const block of blocks) {
    const last = joined.at(-1)
    const isSmall = block.end - block.line < SMALL
    if (
      last &&
      isSmall &&
      block.end - last.line < SMALL * 3 &&
      // What has no name, like an empty line, goes with whatever is above it.
      (last.isSmall || !block.name)
    ) {
      last.end = block.end
      const names = [last.name, block.name].filter(Boolean).join(", ")
      last.name = names.length > 80 ? last.name : names
    } else joined.push({ ...block, isSmall })
  }

  return joined.flatMap(({ line, end, name }) => {
    const pieces: Piece[] = []
    for (let from = line; from <= end; ) {
      const to = breakIn(lines, from, end)
      const text = lines.slice(from - 1, to).join("\n")
      if (text.trim()) pieces.push({ path, from, to, name, text })
      from = to + 1
    }
    return pieces
  })
}

/** Lines longer than this are data, or squeezed together. */
const WIDE = 300

/** Code as an AI gets it: every line with its number, so that it can say where something is, and none that is empty. */
export const numbered = (text: string, from = 1) =>
  text
    .split("\n")
    .flatMap((line, index) => {
      const said = line.trimEnd()
      if (!said) return []
      return `${from + index}| ${said.length > WIDE ? `${said.slice(0, WIDE).toWellFormed()} …` : said}`
    })
    .join("\n")

export type Scored = { piece: Piece; score: number }

/**
 * The best pieces that fit into `room` characters, in the order in which they are in the code. At most `share` of the
 * room goes to one file. A piece that doesn't fit any more is cut short, when a good part of it does.
 */
export function pack(
  scored: Scored[],
  room: number,
  share = 1
): { text: string; pieces: Piece[] } {
  const chosen: { piece: Piece; text: string }[] = []
  const used = new Map<string, number>()
  let left = room
  for (const { piece } of [...scored].sort((a, b) => b.score - a.score)) {
    if (left < 200) break
    const spent = used.get(piece.path) ?? 0
    // A file has a line of its own above its code.
    const extra = spent ? 0 : piece.path.length + 24
    const most = Math.min(left, room * share - spent) - extra
    let text = numbered(piece.text, piece.from)
    let { to } = piece
    if (text.length > most) {
      const end = text.lastIndexOf("\n", most)
      if (end < Math.min(600, text.length / 2)) continue
      text = text.slice(0, end)
      to = Number(/(?:^|\n)(\d+)\| [^\n]*$/.exec(text)?.[1] ?? to)
    }
    chosen.push({ piece: { ...piece, to }, text })
    used.set(piece.path, spent + text.length + extra)
    left -= text.length + extra
  }
  const order = [...used.keys()]
  chosen.sort(
    (a, b) =>
      order.indexOf(a.piece.path) - order.indexOf(b.piece.path) ||
      a.piece.from - b.piece.from
  )
  return {
    text: order
      .map((path) => {
        const own = chosen.filter(({ piece }) => piece.path === path)
        const parts = own.map(
          ({ piece, text }, index) =>
            `${index && own[index - 1].piece.to + 1 < piece.from ? "…\n" : ""}${text}`
        )
        return `<file path=${JSON.stringify(path)}>\n${parts.join("\n")}\n</file>`
      })
      .join("\n\n"),
    pieces: chosen.map(({ piece }) => piece),
  }
}
