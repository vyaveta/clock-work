/** A PDF or Word file as text: its pages, and what is on them. Both readers give this, and the rest builds on it. */

export type FileKind = "pdf" | "docx"

/** One piece of a page: a paragraph, a heading, or a row of a table. */
export type Block = {
  text: string
  /** 1 for a chapter, 2 for what is under it, and so on. Without it, it is ordinary text. */
  level?: number
  /** A row of a table: the table's first row, which says what the columns are. */
  head?: string
}

export type Page = { number: number; blocks: Block[] }

export type Section = { title: string; page: number; level: number }

export type ReadDocument = {
  kind: FileKind
  pages: Page[]
  sections: Section[]
  /** The file doesn't say where its pages start, so that was worked out from the length of the text. */
  guessed: boolean
  /** How many pages have no text on them: scans and pictures. */
  empty: number
}

/** A file that can't be used, with words for the person about why and what to do. */
export class UnreadableFile extends Error {
  constructor(message: string) {
    super(message)
    this.name = "UnreadableFile"
  }
}

/** Bullets from fonts that keep them where no letter is. */
const BULLETS = /[\uF0A7\uF0B7\uF0D8\uF076\uF0FC\u25AA\u25CF\u25E6\u2043]/g

/**
 * Text without what a file has for looks: characters that show nothing, odd spaces, rows of dots. `lines`: keep the
 * line breaks, and the spaces a line starts with.
 */
export function tidy(text: string, lines = false): string {
  const clean = text
    .normalize("NFC")
    .replace(/\r\n?|[\u2028\u2029\u0085]/g, "\n")
    // The database takes no zero characters, and nobody sees the others.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, "")
    .replace(/[\u00AD\u200B\u2060\uFEFF]/g, "")
    .replace(BULLETS, "•")
    .replace(/[\t\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g, " ")
    // From a heading in a list of contents to its page.
    .replace(/ ?(?:[._·…] ?){4,}/g, " … ")
  if (!lines) return clean.replace(/\s+/g, " ").trim()
  return clean
    .replace(/(\S) {2,}/g, "$1 ")
    .replace(/ +\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/^\n+|\s+$/g, "")
}

/** For comparing titles: "2.  The  Method" and "2 the method" are the same. */
export const titleKey = (text: string) =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()

export const charactersIn = (pages: Page[]) =>
  pages.reduce(
    (sum, { blocks }) =>
      sum + blocks.reduce((length, { text }) => length + text.length, 0),
    0
  )

const MOST_SECTIONS = 300

/** The headings of a document, as its table of contents. */
export const sectionsOf = (pages: Page[]): Section[] =>
  pages
    .flatMap(({ number, blocks }) =>
      blocks.flatMap(({ text, level }) =>
        level ? [{ title: text.slice(0, 160), page: number, level }] : []
      )
    )
    .slice(0, MOST_SECTIONS)
