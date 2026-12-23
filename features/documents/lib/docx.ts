/**
 * Reading a Word file (.docx): a zip with the text as XML. It gives the paragraphs with their numbers, the headings,
 * tables and notes, and the pages as Word last laid them out. It runs in the browser and in Node.
 */
import {
  sectionsOf,
  tidy,
  UnreadableFile,
  type Block,
  type Page,
  type ReadDocument,
} from "./document"
import { openZip } from "./zip"

/* The XML. Only what is needed is looked at, without building a tree: these files can be large. */

type Tag = {
  kind: "open" | "close" | "text"
  /** Without what stands before the colon, which differs between programs. */
  name: string
  /** What stands before the colon. */
  space: string
  /** Inside the tag, or the text itself. */
  raw: string
  /** It has nothing in it: `<w:tab/>`. */
  empty: boolean
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
}

const decode = (text: string) =>
  text.includes("&")
    ? text.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (whole, name: string) => {
        if (!name.startsWith("#")) return ENTITIES[name] ?? whole
        const code = /^#x/i.test(name)
          ? parseInt(name.slice(2), 16)
          : Number(name.slice(1))
        return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ""
      })
    : text

function* walk(xml: string): Generator<Tag> {
  let at = 0
  while (at < xml.length) {
    const next = xml.indexOf("<", at)
    if (next < 0) break
    if (next > at)
      yield {
        kind: "text",
        name: "",
        space: "",
        raw: decode(xml.slice(at, next)),
        empty: false,
      }
    if (xml.startsWith("<!--", next)) {
      const end = xml.indexOf("-->", next)
      at = end < 0 ? xml.length : end + 3
      continue
    }
    if (xml.startsWith("<![CDATA[", next)) {
      const end = xml.indexOf("]]>", next)
      const stop = end < 0 ? xml.length : end
      yield {
        kind: "text",
        name: "",
        space: "",
        raw: xml.slice(next + 9, stop),
        empty: false,
      }
      at = stop + 3
      continue
    }
    const end = xml.indexOf(">", next)
    if (end < 0) break
    at = end + 1
    const sign = xml[next + 1]
    if (sign === "?" || sign === "!") continue
    const closes = sign === "/"
    const empty = xml[end - 1] === "/"
    const inside = xml.slice(next + (closes ? 2 : 1), empty ? end - 1 : end)
    const gap = inside.search(/\s/)
    const full = gap < 0 ? inside : inside.slice(0, gap)
    const colon = full.indexOf(":")
    yield {
      kind: closes ? "close" : "open",
      name: full.slice(colon + 1),
      space: colon < 0 ? "" : full.slice(0, colon),
      raw: gap < 0 ? "" : inside.slice(gap),
      empty,
    }
  }
}

/** An attribute, whatever stands before its colon. */
function attribute({ raw }: Tag, name: string): string | undefined {
  const found = new RegExp(
    `(?:\\s|:)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`
  ).exec(raw)
  const value = found?.[1] ?? found?.[2]
  return value === undefined ? undefined : decode(value)
}

const numberOf = (tag: Tag, name = "val") => {
  const value = Number(attribute(tag, name))
  return Number.isInteger(value) ? value : undefined
}

/** `<w:vanish/>` is yes, `<w:vanish w:val="0"/>` is no. */
const isOn = (tag: Tag) =>
  !/^(0|false|off|none)$/i.test(attribute(tag, "val") ?? "")

/* Styles: which paragraphs are headings. */

type Style = {
  name: string
  basedOn?: string
  /** 0 for the highest heading; 9 for ordinary text. */
  outline?: number
  list?: { id?: number; depth?: number }
  breaks?: boolean
}

function readStyles(xml: string | null) {
  const styles = new Map<string, Style>()
  let standard = ""
  let style: Style | null = null
  for (const tag of walk(xml ?? "")) {
    if (tag.kind === "close" && tag.name === "style") style = null
    if (tag.kind !== "open") continue
    if (tag.name === "style") {
      if (attribute(tag, "type") !== "paragraph") continue
      const id = attribute(tag, "styleId") ?? ""
      style = { name: "" }
      styles.set(id, style)
      if (/^(1|true|on)$/.test(attribute(tag, "default") ?? "")) standard = id
      if (tag.empty) style = null
    } else if (!style) continue
    else if (tag.name === "name") style.name = attribute(tag, "val") ?? ""
    else if (tag.name === "basedOn") style.basedOn = attribute(tag, "val")
    else if (tag.name === "outlineLvl") style.outline = numberOf(tag)
    else if (tag.name === "numId")
      style.list = { ...style.list, id: numberOf(tag) }
    else if (tag.name === "ilvl")
      style.list = { ...style.list, depth: numberOf(tag) }
    else if (tag.name === "pageBreakBefore") style.breaks = isOn(tag)
  }

  /** The first answer, from the style itself down to what it is based on. */
  const look = <T>(
    id: string,
    of: (style: Style) => T | undefined
  ): T | undefined => {
    let next: string | undefined = id
    for (let deep = 0; next && deep < 12; deep++) {
      const found = styles.get(next)
      if (!found) return undefined
      const value = of(found)
      if (value !== undefined) return value
      next = found.basedOn
    }
    return undefined
  }

  return {
    standard,
    /** The heading level a style gives. */
    level: (id: string) =>
      look(id, ({ name, outline }) => {
        const heading = /^heading ([1-9])$/i.exec(name)
        if (heading) return Number(heading[1])
        if (/^title$/i.test(name)) return 1
        return outline === undefined ? undefined : outline < 9 ? outline + 1 : 0
      }),
    list: (id: string) => ({
      id: look(id, ({ list }) => list?.id),
      depth: look(id, ({ list }) => list?.depth),
    }),
    breaks: (id: string) => look(id, ({ breaks }) => breaks) ?? false,
    /** A line of a table of contents, which only repeats the headings. */
    contents: (id: string) =>
      /^(toc|table of)/i.test(styles.get(id)?.name ?? ""),
  }
}

/* Numbering: "3.2", "(b)" and the like are not in the text. Word counts them. */

type Depth = { start: number; format: string; text: string; legal?: boolean }

const letters = (value: number) =>
  String.fromCharCode(97 + ((value - 1) % 26)).repeat(
    Math.floor((value - 1) / 26) + 1
  )

function roman(value: number) {
  const parts: [number, string][] = [
    [1000, "m"],
    [900, "cm"],
    [500, "d"],
    [400, "cd"],
    [100, "c"],
    [90, "xc"],
    [50, "l"],
    [40, "xl"],
    [10, "x"],
    [9, "ix"],
    [5, "v"],
    [4, "iv"],
    [1, "i"],
  ]
  let left = Math.min(value, 4999)
  let text = ""
  for (const [size, sign] of parts)
    for (; left >= size; left -= size) text += sign
  return text
}

function written(value: number, format: string) {
  if (value < 1) return String(value)
  if (format === "upperRoman") return roman(value).toUpperCase()
  if (format === "lowerRoman") return roman(value)
  if (format === "upperLetter") return letters(value).toUpperCase()
  if (format === "lowerLetter") return letters(value)
  if (format === "decimalZero") return String(value).padStart(2, "0")
  return String(value)
}

function readNumbering(xml: string | null) {
  const kinds = new Map<number, Depth[]>()
  const lists = new Map<
    number,
    { kind: number; starts: Map<number, number>; own: Map<number, Depth> }
  >()
  let kind: Depth[] | null = null
  let list: number | null = null
  let depth: Depth | null = null
  let override = 0
  for (const tag of walk(xml ?? "")) {
    if (tag.kind === "close") {
      if (tag.name === "abstractNum") kind = null
      if (tag.name === "num") list = null
      if (tag.name === "lvl") depth = null
    }
    if (tag.kind !== "open") continue
    if (tag.name === "abstractNum") {
      kind = []
      kinds.set(numberOf(tag, "abstractNumId") ?? -1, kind)
    } else if (tag.name === "num") {
      list = numberOf(tag, "numId") ?? -1
      lists.set(list, { kind: -1, starts: new Map(), own: new Map() })
    } else if (tag.name === "abstractNumId" && list !== null)
      lists.get(list)!.kind = numberOf(tag) ?? -1
    else if (tag.name === "lvlOverride") override = numberOf(tag, "ilvl") ?? 0
    else if (tag.name === "startOverride" && list !== null)
      lists.get(list)!.starts.set(override, numberOf(tag) ?? 1)
    else if (tag.name === "lvl") {
      depth = { start: 1, format: "decimal", text: "" }
      const at = numberOf(tag, "ilvl") ?? 0
      if (at < 0 || at > 8) continue
      if (kind) kind[at] = depth
      else if (list !== null) lists.get(list)!.own.set(at, depth)
    } else if (!depth) continue
    else if (tag.name === "start") depth.start = numberOf(tag) ?? 1
    else if (tag.name === "numFmt")
      depth.format = attribute(tag, "val") ?? "decimal"
    else if (tag.name === "lvlText") depth.text = attribute(tag, "val") ?? ""
    else if (tag.name === "isLgl") depth.legal = isOn(tag)
  }

  const counts = new Map<number, number[]>()
  const begun = new Set<number>()
  /** What stands before the next paragraph of a list. */
  return (id: number | undefined, at = 0): string => {
    const found = id ? lists.get(id) : undefined
    if (!id || !found || at < 0 || at > 8) return ""
    const depths = Array.from(
      { length: 9 },
      (_, index) => found.own.get(index) ?? kinds.get(found.kind)?.[index]
    )
    const own = depths[at]
    if (!own) return ""
    // Lists of the same kind count on, unless one says to start again.
    const count = counts.get(found.kind) ?? []
    counts.set(found.kind, count)
    if (!begun.has(id)) {
      begun.add(id)
      for (const [index, start] of found.starts) count[index] = start - 1
    }
    count[at] = (count[at] ?? own.start - 1) + 1
    for (let deeper = at + 1; deeper < 9; deeper++) delete count[deeper]
    if (own.format === "none") return ""
    if (own.format === "bullet") return "•"
    return own.text.replace(/%([1-9])/g, (_, place: string) => {
      const index = Number(place) - 1
      const other = depths[index]
      const value = count[index] ?? other?.start ?? 1
      return written(
        value,
        own.legal ? "decimal" : (other?.format ?? "decimal")
      )
    })
  }
}

/* Notes at the foot of a page or at the end. */

function readNotes(xml: string | null, element: "footnote" | "endnote") {
  const notes = new Map<string, string>()
  let id: string | null = null
  let text = ""
  let reads = false
  for (const tag of walk(xml ?? "")) {
    if (tag.name === element) {
      if (tag.kind === "open") {
        id = attribute(tag, "type") ? null : (attribute(tag, "id") ?? null)
        text = ""
      } else if (id !== null) {
        const clean = tidy(text)
        if (clean) notes.set(id, clean)
        id = null
      }
    } else if (tag.name === "t") reads = tag.kind === "open" && !tag.empty
    else if (tag.kind === "text" && reads) text += tag.raw
    else if (tag.name === "p" && tag.kind === "close") text += " "
  }
  return notes
}

/* The document. */

/** Kept by Word for undoing and comparing, or shown a second time for old programs. */
const SKIPPED = new Set([
  "Fallback",
  "del",
  "moveFrom",
  "pPrChange",
  "rPrChange",
  "sectPrChange",
  "tblPrChange",
  "tcPrChange",
  "trPrChange",
  "numberingChange",
])

type Paragraph = {
  text: string
  style: string
  outline?: number
  list?: { id?: number; depth?: number }
  notes: string[]
  /** Something of it was already put on the page before. */
  begun: boolean
}

type Table = {
  head: string
  rows: number
  cells: Block[][]
  /** Where the row starts. */
  page: number
  turned: boolean
}

/** About a page of text, for files that don't say where theirs start. */
const PAGE = 3000

export async function readDocx(
  data: Uint8Array<ArrayBuffer>
): Promise<ReadDocument> {
  const archive = openZip(data)
  if (!archive)
    throw new UnreadableFile(
      "This file is damaged, so it can't be read. Open it in Word, save it again, and add that."
    )
  const main =
    archive.names.find((name) => /^word\/document\d*\.xml$/i.test(name)) ??
    archive.names.find((name) => /(^|\/)document\d*\.xml$/i.test(name))
  if (!main) throw new UnreadableFile(notWord(archive.names))
  const folder = main.slice(0, main.lastIndexOf("/") + 1)
  let parts: (string | null)[]
  try {
    parts = await Promise.all([
      archive.text(main),
      archive.text(`${folder}styles.xml`),
      archive.text(`${folder}numbering.xml`),
      archive.text(`${folder}footnotes.xml`),
      archive.text(`${folder}endnotes.xml`),
      archive.text("docProps/app.xml"),
    ])
  } catch (error) {
    throw new UnreadableFile(
      error instanceof RangeError && error.message === "Too large"
        ? "There is too much in this file to read. Split it, and add the part you need."
        : "This file is damaged, so it can't be read. Open it in Word, save it again, and add that."
    )
  }
  const [xml, styleXml, numberXml, footXml, endXml, about] = parts
  return readBody(xml ?? "", {
    styles: readStyles(styleXml),
    label: readNumbering(numberXml),
    footnotes: readNotes(footXml, "footnote"),
    endnotes: readNotes(endXml, "endnote"),
    counted: Number(/<Pages>(\d+)<\/Pages>/.exec(about ?? "")?.[1]) || 0,
  })
}

function notWord(names: string[]) {
  const other = names.some((name) => name.startsWith("xl/"))
    ? "This is an Excel file."
    : names.some((name) => name.startsWith("ppt/"))
      ? "This is a PowerPoint file."
      : "This is not a Word file."
  return `${other} Save it as a PDF, and add that.`
}

function readBody(
  xml: string,
  known: {
    styles: ReturnType<typeof readStyles>
    label: ReturnType<typeof readNumbering>
    footnotes: Map<string, string>
    endnotes: Map<string, string>
    /** The pages Word counted when it was last saved. */
    counted: number
  }
): ReadDocument {
  const { styles, label } = known
  // Word notes where the pages started when it last showed them. Other programs only have the breaks people made.
  const laidOut = /lastRenderedPageBreak/.test(xml)
  const pages: Page[] = [{ number: 1, blocks: [] }]
  const paragraphs: Paragraph[] = []
  const tables: Table[] = []
  let skipping = ""
  let depth = 0
  let reads = false
  let hidden = false
  let inRun = false

  const put = (block: Block, page = pages.length) => {
    const text = tidy(block.text, block.text.includes("\n"))
    if (!text) return
    const cell = tables.at(-1)?.cells.at(-1)
    if (cell) cell.push({ ...block, text })
    else pages[page - 1].blocks.push({ ...block, text })
  }

  /** Puts down what a paragraph has so far. */
  const flush = (paragraph: Paragraph, ends: boolean) => {
    const { style } = paragraph
    if (styles.contents(style)) return
    let { text } = paragraph
    paragraph.text = ""
    if (ends && paragraph.notes.length) {
      text += ` [${paragraph.notes.map((note) => `Note: ${note}`).join(" ")}]`
      paragraph.notes = []
    }
    const level =
      paragraph.outline !== undefined
        ? paragraph.outline < 9
          ? paragraph.outline + 1
          : 0
        : styles.level(style)
    if (!paragraph.begun && text.trim()) {
      const own = styles.list(style)
      const number = label(
        paragraph.list?.id ?? own.id,
        paragraph.list?.depth ?? own.depth
      )
      if (number) text = `${number} ${text.trimStart()}`
    }
    if (text.trim()) paragraph.begun = true
    // A heading of a whole paragraph is one in name only.
    put({ text, ...(level && text.length <= 300 ? { level } : {}) })
  }

  const turnPage = () => {
    const table = tables[0]
    if (table) {
      // Every cell of a row that goes on over the page says so.
      if (table.turned) return
      table.turned = true
      const started =
        table.cells.some((cell) => cell.length) ||
        paragraphs.some(({ text }) => text.trim())
      pages.push({ number: pages.length + 1, blocks: [] })
      if (!started) table.page = pages.length
      return
    }
    for (const paragraph of paragraphs)
      if (paragraph.text.trim()) flush(paragraph, false)
    pages.push({ number: pages.length + 1, blocks: [] })
  }

  const closeRow = (table: Table) => {
    const cells = table.cells.filter((cell) => cell.length)
    table.cells = []
    if (!cells.length) return
    table.rows++
    const inner = tables.length > 1
    const page = inner ? pages.length : table.page
    const joined = cells.map((cell) => cell.map(({ text }) => text).join(" "))
    // A table that is only there to put things beside each other, like the columns of a CV.
    const loose = cells.length === 1 || joined.some((text) => text.length > 600)
    tables.pop()
    if (loose) for (const block of cells.flat()) put(block, page)
    else {
      const text = joined.join(" | ").replace(/\n/g, " ")
      put({ text, ...(table.head ? { head: table.head } : {}) }, page)
      if (table.rows === 1) table.head = tidy(text)
    }
    tables.push(table)
  }

  for (const tag of walk(xml)) {
    if (skipping) {
      if (tag.name === skipping && !tag.empty)
        depth += tag.kind === "open" ? 1 : -1
      if (!depth) skipping = ""
      continue
    }
    const paragraph = paragraphs.at(-1)
    if (tag.kind === "text") {
      if (reads && !hidden && paragraph) paragraph.text += tag.raw
      continue
    }
    const open = tag.kind === "open"
    if (open && SKIPPED.has(tag.name)) {
      if (!tag.empty) {
        skipping = tag.name
        depth = 1
      }
      continue
    }
    // A drawing's own paragraphs, and formulas, use the same names.
    const word = tag.space !== "a" && tag.space !== "m"
    switch (tag.name) {
      case "p":
        if (!word) break
        if (open && !tag.empty)
          paragraphs.push({
            text: "",
            style: styles.standard,
            notes: [],
            begun: false,
          })
        else if (!open) {
          const done = paragraphs.pop()
          if (done) flush(done, true)
        }
        break
      case "r":
        inRun = open && !tag.empty
        hidden = false
        break
      case "t":
        reads = open && !tag.empty
        break
      case "vanish":
        if (open && inRun) hidden = isOn(tag)
        break
      case "pStyle":
        if (open && paragraph) {
          paragraph.style = attribute(tag, "val") ?? paragraph.style
          if (!laidOut && !tables.length && styles.breaks(paragraph.style))
            turnPage()
        }
        break
      case "outlineLvl":
        if (open && paragraph) paragraph.outline = numberOf(tag)
        break
      case "numId":
        if (open && paragraph)
          paragraph.list = { ...paragraph.list, id: numberOf(tag) }
        break
      case "ilvl":
        if (open && paragraph)
          paragraph.list = { ...paragraph.list, depth: numberOf(tag) }
        break
      case "tab":
        // Inside a paragraph's properties it is a tab stop, not a tab.
        if (open && inRun && paragraph) paragraph.text += " "
        break
      case "br":
      case "cr":
        if (!open || !paragraph || !word) break
        if (attribute(tag, "type") === "page") {
          if (!laidOut) turnPage()
        } else if (attribute(tag, "type") !== "column") paragraph.text += "\n"
        break
      case "lastRenderedPageBreak":
        if (open) turnPage()
        break
      case "pageBreakBefore":
        if (open && !laidOut && !tables.length && isOn(tag)) turnPage()
        break
      case "noBreakHyphen":
        if (open && paragraph) paragraph.text += "-"
        break
      case "footnoteReference":
      case "endnoteReference": {
        if (!open || !paragraph) break
        const notes =
          tag.name === "footnoteReference" ? known.footnotes : known.endnotes
        const note = notes.get(attribute(tag, "id") ?? "")
        if (note) paragraph.notes.push(note)
        break
      }
      // Formulas: a/b, x^2 and x_1 say enough.
      case "num":
        if (!open && tag.space === "m" && paragraph) paragraph.text += "/"
        break
      case "sup":
      case "sub":
        if (open && !tag.empty && tag.space === "m" && paragraph)
          paragraph.text += tag.name === "sup" ? "^" : "_"
        break
      case "tbl":
        if (!word) break
        if (open && !tag.empty)
          tables.push({
            head: "",
            rows: 0,
            cells: [],
            page: pages.length,
            turned: false,
          })
        else if (!open) tables.pop()
        break
      case "tr": {
        const table = tables.at(-1)
        if (!table || !word) break
        if (open) {
          table.cells = []
          table.page = pages.length
          table.turned = false
        } else closeRow(table)
        break
      }
      case "tc":
        if (open && word) tables.at(-1)?.cells.push([])
        break
    }
  }

  const { pages: numbered, guessed } = laidOut
    ? { pages, guessed: false }
    : paginate(pages, known.counted)
  return {
    kind: "docx",
    pages: numbered,
    sections: sectionsOf(numbered),
    guessed,
    empty: 0,
  }
}

/** Splits what stands between two page breaks into pages of a usual length. */
function paginate(
  parts: Page[],
  counted: number
): { pages: Page[]; guessed: boolean } {
  const total = parts
    .flatMap(({ blocks }) => blocks)
    .reduce((sum, { text }) => sum + text.length, 0)
  const size = counted > parts.length ? Math.max(total / counted, 500) : PAGE
  const pages: Page[] = []
  let guessed = false
  for (const { blocks } of parts) {
    let length = Infinity
    let first = true
    for (const block of blocks) {
      // A page is a little longer rather than ending with a heading or starting with half a line.
      if (length + block.text.length / 2 > size) {
        pages.push({ number: pages.length + 1, blocks: [] })
        length = 0
        guessed ||= !first
        first = false
      }
      pages.at(-1)!.blocks.push(block)
      length += block.text.length
    }
  }
  return { pages: pages.length ? pages : [{ number: 1, blocks: [] }], guessed }
}
