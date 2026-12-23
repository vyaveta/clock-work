/**
 * Turning what is drawn on a PDF's pages back into text. A PDF only says which letters go where: there are no
 * paragraphs or headings in it, words can be cut at the end of a line, and every page can repeat its header and
 * footer. This works from positions and sizes alone, so it is the same for every program that makes PDFs.
 */
import { tidy, titleKey, type Block, type Page } from "./document"

/** Some letters, where they are. `y` goes up, as in the PDF. */
export type Piece = {
  text: string
  x: number
  y: number
  width: number
  /** Of the letters, in points. */
  size: number
  font: string
  mono: boolean
  /** Which way it is written, in degrees. 0 is across the page. */
  angle: number
}

export type Line = {
  text: string
  x: number
  right: number
  y: number
  size: number
  font: string
  mono: boolean
  angle: number
}

const SUPERSCRIPT = "⁰¹²³⁴⁵⁶⁷⁸⁹"
const raised = (digits: string) =>
  digits.replace(/\d/g, (digit) => SUPERSCRIPT[Number(digit)])

const isSpace = (text: string) => !text.trim()

/** Puts the pieces that stand beside each other on one line. They come in the order the file draws them. */
export function linesOf(pieces: Piece[]): Line[] {
  const lines: Line[] = []
  let line: (Line & { letters: number }) | null = null
  let spaced = false
  const close = () => {
    if (line && line.text.trim()) {
      const { letters, ...rest } = line
      lines.push({ ...rest, size: rest.size / Math.max(letters, 1) })
    }
    line = null
  }
  for (const piece of pieces) {
    if (!piece.text) continue
    // A space can be as wide as the gap to the next column, so what counts is where the next letters are.
    if (isSpace(piece.text)) {
      spaced = true
      continue
    }
    const size: number = line ? line.size / Math.max(line.letters, 1) : 0
    const gap: number = line ? piece.x - line.right : 0
    const beside =
      line !== null &&
      piece.angle === line.angle &&
      Math.abs(piece.y - line.y) < 0.5 * Math.max(size, piece.size) &&
      gap > -0.6 * Math.max(size, piece.size)
    if (!line || !beside) {
      // The same letters printed twice, a hair apart, only look bold.
      const last: Line | null = line
      if (
        last &&
        last.text.endsWith(piece.text) &&
        piece.text.length > 2 &&
        Math.abs(piece.y - last.y) < 1 &&
        Math.abs(piece.x + piece.width - last.right) < 2
      )
        continue
      close()
      spaced = false
      line = {
        text: piece.text,
        x: piece.x,
        right: piece.x + piece.width,
        y: piece.y,
        size: piece.size * piece.text.length,
        letters: piece.text.length,
        font: piece.font,
        mono: piece.mono,
        angle: piece.angle,
      }
      continue
    }
    // A small number above the line: a power, or the number of a note.
    const small =
      piece.size < 0.8 * size &&
      piece.y > line.y + 0.15 * size &&
      /^\d+$/.test(piece.text.trim())
    const text = small ? raised(piece.text) : piece.text
    if (gap > 2 * size && !/^\W{0,2}\w{0,3}[.)]?\W?$/.test(line.text))
      line.text = `${line.text.trimEnd()} | `
    else if (
      (spaced || gap > 0.17 * size) &&
      !/\s$/.test(line.text) &&
      !/^\s/.test(text) &&
      !small
    )
      line.text += " "
    spaced = false
    line.text += text
    line.right = Math.max(line.right, piece.x + piece.width)
    if (!small) {
      // The font of most of the line is the line's.
      if (piece.text.length > line.letters) {
        line.font = piece.font
        line.mono = piece.mono
      }
      line.size += piece.size * piece.text.length
      line.letters += piece.text.length
    }
  }
  close()
  return lines
}

/** The value that most of the letters have. */
function usual<T>(lines: Line[], of: (line: Line) => T): T | null {
  const letters = new Map<T, number>()
  for (const line of lines) {
    const value = of(line)
    letters.set(value, (letters.get(value) ?? 0) + line.text.length)
  }
  let best: T | null = null
  for (const [value, count] of letters)
    if (best === null || count > letters.get(best)!) best = value
  return best
}

const half = (size: number) => Math.round(size * 2) / 2

const PAGE_NUMBER =
  /^\W*((page|seite|página|pagina|страница)?\s*\d{1,4}\s*((of|\/|von|de|di|из)\s*\d{1,4})?|[ivxlc]{1,7})\W*$/iu

/**
 * What makes a line the same as one on another page: its words and its place. "14 | Annual report" and "Annual report
 * | 15" are the same when they are on pages 14 and 15, but "Exercise 3" at the top of page 9 is not a page number.
 */
function repeats({ text, y }: Line, page: number): string[] {
  const at = Math.round(y / 4)
  const keys = [`${titleKey(text)}@${at}`]
  const before = /^\W*(\d{1,4})\W+(.*)$/u.exec(text)
  const after =
    /^(.*?)\W+(\d{1,4})(\s*(of|\/|von|de|di|из)\s*\d{1,4})?\W*$/u.exec(text)
  const [number, rest] = before
    ? [before[1], before[2]]
    : after
      ? [after[2], after[1]]
      : []
  if (number)
    keys.push(`${titleKey(rest ?? "")}@${at}+${Number(number) - page}`)
  return keys
}

/**
 * Takes off what stands at the top and the bottom of page after page. The first time, a title stays: it may be the
 * only place that has it.
 */
export function withoutHeaders(pages: Line[][]): Line[][] {
  const body = usual(pages.flat(), (line) => half(line.size)) ?? 0
  const edges = pages.map((lines, page) => {
    const down = [...lines].sort((a, b) => b.y - a.y)
    return new Map(
      [...down.slice(0, 2), ...down.slice(-2)].map((line) => {
        const [same, numbered] = repeats(line, page)
        // A big "Question 5" on page 5 is a heading.
        return [
          line,
          numbered && line.size <= body * 1.05 ? [same, numbered] : [same],
        ]
      })
    )
  })
  const seen = new Map<string, number>()
  for (const lines of edges)
    for (const key of new Set([...lines.values()].flat()))
      seen.set(key, (seen.get(key) ?? 0) + 1)
  const kept = new Set<string>()
  return pages.map((lines, index) =>
    lines.filter((line) => {
      const keys = edges[index].get(line)
      if (!keys) return true
      if (lines.length > 1 && pages.length > 1 && PAGE_NUMBER.test(line.text))
        return false
      const key = keys.find((item) => (seen.get(item) ?? 0) >= 3)
      if (!key) return true
      const first = !kept.has(key) && /\p{L}{3}/u.test(line.text)
      kept.add(key)
      return first
    })
  )
}

export type Outline = { title: string; level: number }

/** Which lines are headings, and how deep: those of the file's own table of contents, and those that stand out. */
export function headingLevels(
  pages: Line[][],
  outline: Outline[]
): (line: Line) => number | undefined {
  const all = pages.flat()
  const body = usual(all, (line) => half(line.size)) ?? 0
  const font = usual(all, (line) => line.font)
  const named = new Map(
    outline.map(({ title, level }) => [titleKey(title), level])
  )
  // "3.2 Method" can be "Method" in the table of contents, and the other way round.
  const bare = (key: string) => key.replace(/^(\d+ )+/, "")
  for (const { title, level } of outline) {
    const key = bare(titleKey(title))
    if (key && !named.has(key)) named.set(key, level)
  }
  const standsOut = (line: Line) =>
    line.size >= body * 1.15 &&
    line.text.length <= 160 &&
    /\p{L}{2}/u.test(line.text) &&
    !/ \| /.test(line.text)
  const sizes = [
    ...new Set(all.filter(standsOut).map((line) => half(line.size))),
  ].sort((a, b) => b - a)

  return (line) => {
    if (line.mono) return undefined
    const key = titleKey(line.text)
    if (!key) return undefined
    const known = named.get(key) ?? named.get(bare(key))
    if (known && line.size >= body * 0.95 && line.text.length <= 200)
      return Math.min(known, 6)
    if (standsOut(line)) return Math.min(sizes.indexOf(half(line.size)) + 1, 3)
    // As big as the rest, but in another font: "2.1 Scope", "ABSTRACT".
    if (line.font === font || line.size < body * 0.95 || line.text.length > 120)
      return undefined
    const number =
      /^(\d{1,3}(?:\.\d{1,3}){0,3})\.?\s+\p{Lu}[^|]*[^.,;:|]$/u.exec(line.text)
    if (number)
      return Math.min(
        Math.max(number[1].split(".").length, sizes.length + 1),
        6
      )
    if (/^(chapter|section|article|appendix|part)\s+[\dA-Z]/i.test(line.text))
      return 1
    const letters = line.text.replace(/[^\p{L}]/gu, "")
    return line.text.length <= 60 &&
      letters.length >= 4 &&
      letters === letters.toUpperCase() &&
      letters !== letters.toLowerCase()
      ? 2
      : undefined
  }
}

const LIST_ITEM =
  /^(?:[•*‣▸–—-]|\(?(?:\d{1,3}|[a-zA-Z]|[ivxIVX]{1,5})[.)])\s+\S/
const LEADERS = /(?:[._·…] ?){4,}\s*[\divxlc]*\s*$/i

const middle = (values: number[]) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0

/** Program code without the space that all of its lines start with. */
function outdent(code: string) {
  const lines = code.split("\n")
  const least = Math.min(
    ...lines.filter((line) => line.trim()).map((line) => line.search(/\S/))
  )
  return lines.map((line) => line.slice(least)).join("\n")
}

/** Joins the lines of a page into paragraphs. */
export function blocksOf(
  lines: Line[],
  levelOf: (line: Line) => number | undefined
): Block[] {
  // How far apart the lines of a paragraph are here.
  const steps = lines.flatMap((line, index) => {
    const step = index ? lines[index - 1].y - line.y : 0
    return step > 0.8 * line.size && step < 2.2 * line.size ? [step] : []
  })
  const leading = middle(steps)

  const margin = Math.max(...lines.map(({ right }) => right))
  /** How far a line could go: to the column beside it, or to the end of the page's text. */
  const edgeOf = (line: Line) =>
    Math.min(
      margin,
      ...lines
        .filter(
          ({ x, y }) =>
            x > line.right && Math.abs(y - line.y) < 4 * Math.max(leading, 1)
        )
        .map(({ x }) => x - line.size)
    )
  /** The next word had room on this line, so the line ends there for a reason. */
  const endsEarly = (line: Line, next: Line) => {
    const letter = (line.right - line.x) / line.text.length
    const word = /^\S*/.exec(next.text)![0].length + 2
    const edge = edgeOf(line)
    if (line.right + word * letter >= edge) return false
    // Some programs only count letters, so none of their lines is as long as another. There, a sentence that goes on
    // tells: "the notice" - "period is three months".
    const goesOn = /[^.!?:;]$/.test(line.text) && /^\p{Ll}/u.test(next.text)
    return !goesOn || line.right - line.x < 0.6 * (edge - line.x)
  }

  const blocks: (Block & { code: boolean })[] = []
  let before: Line | null = null
  for (const line of lines) {
    const level = levelOf(line)
    const last = blocks.at(-1)
    const step = before ? before.y - line.y : 0
    // The next column starts at the top again.
    const jumps = before !== null && (step < 0 || line.angle !== before.angle)
    const near = !jumps && step <= Math.max(leading * 1.35, line.size * 1.25)
    const sameSize =
      before !== null &&
      Math.abs(line.size - before.size) < 0.12 * Math.max(line.size, 1)
    const row = / \| /.test(line.text)

    if (line.mono) {
      const letter = (line.right - line.x) / line.text.length
      const text = `${" ".repeat(Math.max(0, Math.round(line.x / letter)))}${line.text}`
      if (last?.code && !jumps && step < line.size * 3)
        last.text += `${step > line.size * 1.9 ? "\n\n" : "\n"}${text}`
      else blocks.push({ text, code: true })
      before = line
      continue
    }

    const goesOn =
      last !== undefined &&
      before !== null &&
      !last.code &&
      !row &&
      !/ \| /.test(before.text) &&
      last.level === level &&
      sameSize &&
      !LIST_ITEM.test(line.text) &&
      (jumps
        ? !level && /[^.!?:;]$/.test(last.text) && /^\p{Ll}/u.test(line.text)
        : near &&
          // A new paragraph can be one that starts a little to the right.
          !(line.x - before.x > 0.9 * line.size && /[.!?:]$/.test(last.text)))
    if (goesOn && last && before) {
      if (/\p{L}[-‐]$/u.test(last.text) && /^\p{Ll}/u.test(line.text))
        last.text = last.text.slice(0, -1) + line.text
      else if (/\S[-‐]$/.test(last.text) && /^[\p{L}\p{N}]/u.test(line.text))
        last.text += line.text
      else {
        const alone =
          !jumps &&
          ((!level && endsEarly(before, line)) || LEADERS.test(before.text))
        last.text += (alone ? "\n" : " ") + line.text
      }
    } else blocks.push({ text: line.text, level, code: false })
    before = line
  }

  return blocks.flatMap(({ text, level, code }) => {
    const clean = tidy(code ? outdent(text) : text, code || text.includes("\n"))
    return clean ? [{ text: clean, ...(level ? { level } : {}) }] : []
  })
}

/** All of it: from the pieces on each page to the text of the document. */
export function layOut(pieces: Piece[][], outline: Outline[] = []): Page[] {
  const lines = withoutHeaders(pieces.map(linesOf))
  const levelOf = headingLevels(lines, outline)
  return lines.map((page, index) => ({
    number: index + 1,
    blocks: blocksOf(page, levelOf),
  }))
}
