/**
 * Reading a PDF with pdf.js, which Mozilla makes for Firefox. The library is handed in, so that the browser loads it
 * only when someone adds a PDF, and the tests can use the same code.
 */
import {
  sectionsOf,
  UnreadableFile,
  type ReadDocument,
  type Section,
} from "./document"
import { layOut, type Outline, type Piece } from "./pdf-layout"

type PdfLibrary = typeof import("pdfjs-dist/legacy/build/pdf.mjs")
type Pdf = Awaited<ReturnType<PdfLibrary["getDocument"]>["promise"]>
type OutlineItem = Awaited<ReturnType<Pdf["getOutline"]>>[number]

export type Watch = {
  /** Called with how many pages there are. What it throws ends the reading. */
  onPages?: (pages: number) => void
  onProgress?: (part: number) => void
  signal?: AbortSignal
}

const LOCKED =
  "This PDF is locked with a password. Save a copy without one, and add that."
const DAMAGED =
  "This PDF can't be read. It may be damaged: open it, print it to a new PDF, and add that."

const degrees = (a: number, b: number) =>
  Math.round((Math.atan2(b, a) * 180) / Math.PI)

/** The text of one page, with everything turned so that it runs from left to right. */
async function piecesOf(pdf: Pdf, number: number): Promise<Piece[]> {
  const page = await pdf.getPage(number)
  try {
    const { items, styles } = await page.getTextContent()
    return items.flatMap((item) => {
      if (!("str" in item) || !item.str) return []
      const [a, b, c, d, e, f] = item.transform as number[]
      const angle = degrees(a, b)
      const turn = (-angle * Math.PI) / 180
      return [
        {
          text: item.str,
          x: e * Math.cos(turn) - f * Math.sin(turn),
          y: e * Math.sin(turn) + f * Math.cos(turn),
          width: item.width,
          size: Math.hypot(c, d) || item.height,
          font: item.fontName,
          mono: styles[item.fontName]?.fontFamily === "monospace",
          angle,
        },
      ]
    })
  } finally {
    page.cleanup()
  }
}

/** The table of contents that the file itself has, with the page of each entry where it can be found. */
async function contentsOf(pdf: Pdf): Promise<(Outline & { page?: number })[]> {
  const found: (Outline & { page?: number })[] = []
  const pageOf = async (item: OutlineItem) => {
    const place =
      typeof item.dest === "string"
        ? await pdf.getDestination(item.dest)
        : item.dest
    const target: unknown = place?.[0]
    if (typeof target === "number") return target + 1
    if (!target || typeof target !== "object") return undefined
    return (
      (await pdf.getPageIndex(target as Parameters<Pdf["getPageIndex"]>[0])) + 1
    )
  }
  const walk = async (items: OutlineItem[], level: number) => {
    for (const item of items) {
      if (found.length >= 300) return
      const title = item.title.trim()
      if (title)
        found.push({
          title,
          level,
          page: await pageOf(item).catch(() => undefined),
        })
      if (item.items?.length && level < 6)
        await walk(item.items as OutlineItem[], level + 1)
    }
  }
  try {
    await walk((await pdf.getOutline()) ?? [], 1)
  } catch {
    // The text is what matters. A broken table of contents is no reason to give up.
  }
  return found
}

export async function readPdf(
  pdfjs: PdfLibrary,
  data: Uint8Array<ArrayBuffer>,
  { onPages, onProgress, signal }: Watch = {},
  /** Tables for older Chinese, Japanese and Korean PDFs, which leave out what their letters are. */
  letterTables?: string
): Promise<ReadDocument> {
  const loading = pdfjs.getDocument({
    data,
    verbosity: 0,
    // Only its text is wanted: nothing is drawn.
    disableFontFace: true,
    ...(letterTables ? { cMapUrl: letterTables, cMapPacked: true } : {}),
  })
  try {
    const pdf = await loading.promise
    onPages?.(pdf.numPages)
    const contents = await contentsOf(pdf)
    const pieces: Piece[][] = []
    for (let number = 1; number <= pdf.numPages; number++) {
      signal?.throwIfAborted()
      pieces.push(await piecesOf(pdf, number))
      onProgress?.(number / pdf.numPages)
    }
    const pages = layOut(pieces, contents)
    const text = pages
      .flatMap(({ blocks }) => blocks.map((block) => block.text))
      .join(" ")
    const empty = pages.filter(
      ({ blocks }) =>
        blocks.reduce((sum, block) => sum + block.text.length, 0) < 3
    ).length
    // A stamp or a page number is all that some scans have.
    if (text.length < 20 * pages.length && empty >= pages.length / 2)
      throw new UnreadableFile(
        "This PDF is a scan: its pages are pictures, with no text I can read. Run it through text recognition (OCR) first, for example by opening it in Google Docs, and add the result."
      )
    const unknown = text.match(/[\p{Co}\uFFFD]/gu)?.length ?? 0
    if (unknown > text.length * 0.2)
      throw new UnreadableFile(
        "The text of this PDF can't be read: it doesn't say which letters it shows. Try the original file, or print it to a new PDF."
      )
    const known = contents.flatMap(({ title, level, page }): Section[] =>
      page ? [{ title: title.slice(0, 160), level, page }] : []
    )
    return {
      kind: "pdf",
      pages,
      sections: known.length >= 3 ? known : sectionsOf(pages),
      guessed: false,
      empty,
    }
  } catch (error) {
    if (!(error instanceof Error)) throw error
    if (error.name === "PasswordException") throw new UnreadableFile(LOCKED)
    if (
      /^(InvalidPDF|MissingPDF|Unknown|UnexpectedResponse|Format)/.test(
        error.name
      )
    )
      throw new UnreadableFile(DAMAGED)
    throw error
  } finally {
    await loading.destroy()
  }
}
