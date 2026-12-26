/** The places in the code that an answer names, like [src/login.ts:12-30], so that they can be opened. Pure. */
import { nameOf } from "./language"

export type Ref = {
  path: string
  /** Without one, it is about the whole file. */
  line?: number
  end?: number
}

/** Stands for a place in Markdown while it is parsed. Nobody types these characters. */
const OPEN = "\uE000"
const CLOSE = "\uE001"
const MARK = /\uE000(\d+)\uE001/g

const RANGE = String.raw`L?(\d{1,6})(?:\s?[-–]\s?L?(\d{1,6}))?`
const LINES = new RegExp(String.raw`^(?::\s?|#|,? lines? )${RANGE}`, "i")
const MORE = new RegExp(String.raw`^\s?,\s?${RANGE}(?=\s?[,\])】])`, "i")

export type Marked = { text: string; refs: Ref[] }
export type RefFinder = (source: string) => Marked

export function refFinder(files: { path: string; lines: number }[]): RefFinder {
  const byName = new Map<string, { path: string; lines: number }[]>()
  for (const file of files) {
    const name = nameOf(file.path)
    const list = byName.get(name)
    if (list) list.push(file)
    else byName.set(name, [file])
  }

  /** The file whose path ends here, and where in the text that starts. */
  function fileAt(text: string, start: number, end: number) {
    const name = text.slice(start, end)
    let best: { file: { path: string; lines: number }; length: number } | null =
      null
    let isSure = true
    for (const file of byName.get(name) ?? []) {
      const { path } = file
      let from = 0
      while (from >= 0 && !text.endsWith(path.slice(from), end)) {
        const slash = path.indexOf("/", from)
        from = slash < 0 ? -1 : slash + 1
      }
      if (from < 0) continue
      const length = path.length - from
      // The end of another path that isn't here: "other/login.ts".
      if (from > 0 && /[\w/.@$)\]-]/.test(text[end - length - 1] ?? ""))
        continue
      if (!best || length > best.length) {
        best = { file, length }
        isSure = true
      } else if (length === best.length) {
        // "index.ts" is the one at the top, when there is one.
        if (from === 0) {
          best = { file, length }
          isSure = true
        } else if (best.file.path.length !== best.length) isSure = false
      }
    }
    return best && isSure ? { file: best.file, start: end - best.length } : null
  }

  return (source) => {
    const refs: Ref[] = []
    const markOf = (ref: Ref) => `${OPEN}${refs.push(ref) - 1}${CLOSE}`

    /** Puts marks in a text. `whole`: only when there is nothing else in it. */
    const mark = (text: string, whole = false): string | null => {
      let said = ""
      let last = 0
      for (const { 0: name, index } of text.matchAll(/[\w.$@+~-]*[\w$~]/g)) {
        if (index < last || !byName.has(name)) continue
        const found = fileAt(text, index, index + name.length)
        if (!found || found.start < last) continue
        let end = index + name.length
        const refsHere: Ref[] = []
        const { path, lines } = found.file
        const add = (from: string, to?: string) => {
          const line = Number(from)
          const until = Number(to ?? from)
          // A line that isn't there was made up. The file is still right.
          if (line >= 1 && line <= lines)
            refsHere.push({
              path,
              line,
              ...(until > line ? { end: Math.min(until, lines) } : {}),
            })
        }
        const first = LINES.exec(text.slice(end, end + 40))
        // A name without a dot, like "Dockerfile", is a word too.
        if (!first && !name.includes(".")) continue
        if (first) {
          end += first[0].length
          add(first[1], first[2])
          for (;;) {
            const more = MORE.exec(text.slice(end, end + 40))
            if (!more) break
            end += more[0].length
            add(more[1], more[2])
          }
        }
        if (!refsHere.length) refsHere.push({ path })
        if (whole && (found.start > 2 || end < text.length)) return null
        said +=
          text
            .slice(last, found.start)
            .replace(/(?:^|(?<=[\s([【]))\.?\/$/, "") +
          refsHere.map(markOf).join("")
        last = end
      }
      return last || !whole ? said + text.slice(last) : null
    }

    const text = source
      // What is in a block of code stays as it is.
      .split(
        /(^[ \t]*(?:```|~~~)[\s\S]*?(?:^[ \t]*(?:```|~~~)[^\n]*$|$(?![\s\S])))/m
      )
      .map((part, index) =>
        index % 2
          ? part
          : part
              .split(/(`[^`\n]+`)/)
              .map((piece, place) =>
                place % 2
                  ? (mark(piece.slice(1, -1), true) ?? piece)
                  : mark(piece)
              )
              .join("")
      )
      .join("")
      // [login.ts:12](src/login.ts#L12) says it twice.
      .replace(/\[([^\]\n]*)\]\(\s*(\uE000\d+\uE001)\s*\)/g, "$2")
      // Brackets with nothing but places in them have done their job.
      .replace(
        /[[(【]\s*((?:\uE000\d+\uE001[\s,;]*(?:and\s+)?)+)[\])】]/g,
        (_, inside: string) =>
          [...inside.matchAll(MARK)].map(([mark]) => mark).join("")
      )
    return { text, refs }
  }
}

/** A text with marks, as its words and its places. */
export function partsWith(text: string, refs: Ref[]): (string | Ref)[] {
  const parts: (string | Ref)[] = []
  let last = 0
  for (const match of text.matchAll(MARK)) {
    if (match.index > last) parts.push(text.slice(last, match.index))
    const ref = refs[Number(match[1])]
    if (ref) parts.push(ref)
    last = match.index + match[0].length
  }
  if (last < text.length) parts.push(text.slice(last))
  return parts
}

/** "login.ts:12-30". */
export const refText = ({ path, line, end }: Ref, name = path) =>
  `${name}${line ? `:${line}${end ? `-${end}` : ""}` : ""}`

/** An answer to be read aloud, without the places in it. */
export const withoutRefs = (source: string, find: RefFinder) =>
  find(source)
    .text.replace(/\s?\uE000\d+\uE001/g, "")
    .replace(/\s+(?=[.,;:!?])/g, "")

/** Reads "login.ts:12-30" again. */
export function parseRef(text: string): Ref | null {
  const [, path, line, end] =
    /^(.+?)(?::(\d{1,7})(?:-(\d{1,7}))?)?$/.exec(text) ?? []
  if (!path) return null
  return {
    path,
    ...(line ? { line: Number(line) } : {}),
    ...(end ? { end: Number(end) } : {}),
  }
}
