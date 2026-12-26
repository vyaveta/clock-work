/**
 * Code with its comments and the insides of its strings blanked out, so that looking for "import" or a bracket never
 * finds one in a comment or a text. Every character keeps its place, and with it its line. Pure.
 */

export type Style = {
  /** Comments that start with "//", or are between "/*" and its end. */
  slash?: boolean
  /** Comments that start with "#". */
  hash?: boolean
  /** Comments that start with "--". */
  dash?: boolean
  /** The quotes that hold a text on one line. */
  quotes: string
  /** Backticks hold a text over several lines. "code": with code between "${" and "}". */
  backtick?: "code" | "raw"
  /** Three quotes hold a text over several lines. */
  triple?: boolean
  /** A slash can start a regular expression. */
  regex?: boolean
}

export type Masked = {
  code: string
  /** Where the comments are, in order. */
  comments: { start: number; end: number }[]
}

const blank = (text: string) => text.replace(/[^\n]/g, " ")

/** Words a string can follow without a space: anything else before a quote makes it an apostrophe. */
const BEFORE_STRING =
  /(?:^|[^\w$])(?:return|case|from|import|typeof|in|of|else|default|await|yield|print|echo|and|or|not|[fFrRbBuU]{1,2})$/

const BEFORE_REGEX =
  /(?:^|[(,=:[!&|?{;+\-*%~^]|=>|(?:^|[^\w$.])(?:return|case|typeof|in|of|else|do|void|throw|new|delete))$/

/** Where a text that starts after `at` ends on its line. -1: it doesn't. */
function endOfText(source: string, at: number, quote: string) {
  for (let index = at + 1; index < source.length; index++) {
    const char = source[index]
    if (char === "\\") index++
    else if (char === quote) return index
    else if (char === "\n") return -1
  }
  return -1
}

/** Where a regular expression that starts at `at` ends. -1: it is no such thing. */
function endOfRegex(source: string, at: number) {
  let inClass = false
  for (let index = at + 1; index < source.length; index++) {
    const char = source[index]
    if (char === "\n") return -1
    if (char === "\\") index++
    else if (char === "[") inClass = true
    else if (char === "]") inClass = false
    else if (char === "/" && !inClass) return index
  }
  return -1
}

export function maskCode(source: string, style: Style): Masked {
  const comments: Masked["comments"] = []
  let code = ""
  /** Up to where the code was copied. */
  let copied = 0
  let at = 0
  /** Open braces in each "${ }" around this place, innermost last. */
  const inside: number[] = []

  const hide = (start: number, end: number) => {
    code += source.slice(copied, start) + blank(source.slice(start, end))
    copied = at = end
  }
  const comment = (end: number) => {
    const to = end < 0 ? source.length : end
    comments.push({ start: at, end: to })
    hide(at, to)
  }
  /** Goes on in a text between backticks, up to its end or the next "${". */
  const template = (start: number) => {
    let index = start
    for (; index < source.length; index++) {
      if (source[index] === "\\") index++
      else if (source[index] === "`") {
        hide(start, index)
        at = index + 1
        return
      } else if (
        style.backtick === "code" &&
        source[index] === "$" &&
        source[index + 1] === "{"
      ) {
        hide(start, index)
        at = index + 2
        inside.push(0)
        return
      }
    }
    hide(start, source.length)
  }

  while (at < source.length) {
    const char = source[at]
    const next = source[at + 1]
    if (style.slash && char === "/" && next === "/" && source[at - 1] !== ":")
      comment(source.indexOf("\n", at))
    else if (style.slash && char === "/" && next === "*") {
      const end = source.indexOf("*/", at + 2)
      comment(end < 0 ? end : end + 2)
    } else if (
      (style.hash && char === "#" && !/[$\w{]/.test(source[at - 1] ?? "")) ||
      (style.dash && char === "-" && next === "-")
    )
      comment(source.indexOf("\n", at))
    else if (
      style.triple &&
      (char === '"' || char === "'") &&
      next === char &&
      source[at + 2] === char
    ) {
      const end = source.indexOf(char.repeat(3), at + 3)
      hide(at + 3, end < 0 ? source.length : end)
      at = Math.min(source.length, at + 3)
    } else if (style.backtick && char === "`") template(at + 1)
    else if (style.quotes.includes(char)) {
      const before = source.slice(Math.max(0, at - 8), at)
      const end =
        /[\w$]$/.test(before) && !BEFORE_STRING.test(before)
          ? -1
          : endOfText(source, at, char)
      if (end < 0) at++
      else {
        hide(at + 1, end)
        at = end + 1
      }
    } else if (
      style.regex &&
      char === "/" &&
      next !== ">" &&
      BEFORE_REGEX.test(source.slice(Math.max(0, at - 40), at).trimEnd())
    ) {
      const end = endOfRegex(source, at)
      if (end < 0) at++
      else {
        hide(at + 1, end)
        at = end + 1
      }
    } else {
      if (inside.length) {
        if (char === "{") inside[inside.length - 1]++
        else if (char === "}" && inside[inside.length - 1]-- === 0) {
          inside.pop()
          template(at + 1)
          continue
        }
      }
      at++
    }
  }
  return { code: code + source.slice(copied), comments }
}

/** Where each line starts. */
export function lineStarts(source: string): number[] {
  const starts = [0]
  for (
    let at = source.indexOf("\n");
    at >= 0;
    at = source.indexOf("\n", at + 1)
  )
    starts.push(at + 1)
  return starts
}

/** The number of the line a place is on, counted from 1. */
export function lineAt(starts: number[], place: number): number {
  let low = 0
  let high = starts.length - 1
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    if (starts[middle] <= place) low = middle
    else high = middle - 1
  }
  return low + 1
}

/** The text that starts with the quote at `at`. What a template puts into it becomes a star: "/users/*". */
export function textAt(source: string, at: number): string {
  const quote = source[at]
  if (quote !== "`") {
    const end = endOfText(source, at, quote)
    return end < 0 ? "" : source.slice(at + 1, end)
  }
  let text = ""
  let depth = 0
  for (let index = at + 1; index < source.length; index++) {
    const char = source[index]
    if (depth) {
      if (char === "{") depth++
      else if (char === "}") depth--
    } else if (char === "`") return text
    else if (char === "$" && source[index + 1] === "{") {
      text += "*"
      depth = 1
      index++
    } else text += char
    if (index - at > 2000) return ""
  }
  return ""
}

/** Marks a sentence of a comment that says nothing about the code. */
const NO_ABOUT =
  /eslint|prettier|biome-|@ts-|istanbul|copyright|licen[sc]e|spdx|webpack|vite-ignore|sourcemap|todo|fixme|^[-=*_\s/#]*$|[;{}]\s*$|^\s*[@<]/i

/** What a comment says, as one or two plain sentences. Empty when it isn't about the code. */
export function plainComment(comment: string, most = 180): string {
  const text = comment
    .replace(/^\s*(?:\/\*+!?|<!--)/, "")
    .replace(/(?:\*+\/|-->)\s*$/, "")
    .split("\n")
    .map((line) => line.replace(/^\s*(?:\*(?!\*)|\/{2,}!?|#+!?|--)\s?/, ""))
    .join("\n")
    // What comes after an empty line, or a tag like @param, is more than is needed here.
    .replace(/^\s+/, "")
    .split(/\n\s*\n|\n\s*@\w/)[0]
    .replace(/\s+/g, " ")
    .trim()
  if (!/\p{L}{2}/u.test(text) || NO_ABOUT.test(text)) return ""
  return shorten(text, most)
}

/** The first `most` characters of a text, ending with a whole word, and never with half a character. */
export function shorten(text: string, most: number): string {
  if (text.length <= most) return text
  const part = text.slice(0, most)
  const stop = part.lastIndexOf(". ")
  if (stop > most / 3) return part.slice(0, stop + 1)
  const space = part.lastIndexOf(" ")
  return `${part.slice(0, space > most / 2 ? space : most - 1).replace(/[\uD800-\uDBFF]$/, "")}…`
}

/** What the comments of a file say, by what is under them. */
export function commentsAbove(source: string, comments: Masked["comments"]) {
  // Several lines that each start with "//" are one comment.
  const joined: Masked["comments"] = []
  for (const comment of comments) {
    const last = joined.at(-1)
    const isLine = (place: number) =>
      /^(?:\/\/|#|--)/.test(source.slice(place, place + 2))
    if (
      last &&
      isLine(last.start) &&
      isLine(comment.start) &&
      /^\n[^\S\n]*$/.test(source.slice(last.end, comment.start))
    )
      last.end = comment.end
    else joined.push({ ...comment })
  }
  const said = ({ start, end }: { start: number; end: number }) =>
    plainComment(source.slice(start, end))
  const above = (place: number) => {
    const comment = joined.findLast(({ end }) => end <= place)
    return comment &&
      /^[^\S\n]*\n?[^\S\n]*$/.test(source.slice(comment.end, place))
      ? comment
      : undefined
  }
  return {
    /** What is said about the thing that starts at `place`. */
    of(place: number) {
      const comment = above(place)
      return comment ? said(comment) : ""
    },
    /** What is said about the whole file, before the first thing in it. `alone`: a comment on that is about the file too. */
    header(first: number, alone: boolean) {
      const own = first === Infinity ? undefined : above(first)
      const header = joined.find(
        (comment) =>
          comment.start < first && (alone || comment !== own) && said(comment)
      )
      return header ? said(header) : ""
    },
  }
}
