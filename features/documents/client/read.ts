/**
 * Reading a file someone picked. It happens here, on their own device: the file itself is never uploaded, only the
 * text that is found in it.
 */
import { UnreadableFile, type ReadDocument } from "../lib/document"
import { readDocx } from "../lib/docx"
import { readPdf, type Watch } from "../lib/pdf"

/** Larger files are nearly all pictures, and a phone may not have the memory to open them. */
export const MOST_BYTES = 60 * 1024 * 1024

export const ACCEPTED =
  ".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"

const starts = (data: Uint8Array, ...bytes: number[]) =>
  bytes.every((byte, index) => data[index] === byte)

/** Text as an old Word file keeps the names inside it: every letter followed by a zero. */
const holds = (data: Uint8Array, name: string) =>
  new TextDecoder("latin1")
    .decode(data.subarray(0, 200_000))
    .includes([...name].join("\0"))

async function readPdfHere(data: Uint8Array<ArrayBuffer>, watch: Watch) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs")
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/legacy/build/pdf.worker.min.mjs",
    import.meta.url
  ).toString()
  return readPdf(
    pdfjs,
    data,
    watch,
    // Only fetched by the few files that need them.
    `https://cdn.jsdelivr.net/npm/pdfjs-dist@${pdfjs.version}/cmaps/`
  )
}

/** What a file really is, whatever its name says. */
export async function readFile(
  file: File,
  watch: Watch = {}
): Promise<ReadDocument> {
  if (file.size > MOST_BYTES)
    throw new UnreadableFile(
      `This file is ${Math.round(file.size / 1024 / 1024)} MB, and ${MOST_BYTES / 1024 / 1024} MB is the most that can be read here. Make it smaller, for example by leaving out pictures.`
    )
  let data: Uint8Array<ArrayBuffer>
  try {
    data = new Uint8Array(await file.arrayBuffer())
  } catch {
    throw new UnreadableFile(
      "This file could not be opened. If it is kept online, download it first."
    )
  }
  if (!data.length) throw new UnreadableFile("This file is empty.")
  // "%PDF-" can come after a few stray bytes.
  const head = new TextDecoder("latin1").decode(data.subarray(0, 1024))
  let read: ReadDocument
  if (head.includes("%PDF-")) read = await readPdfHere(data, watch)
  else if (starts(data, 0x50, 0x4b)) read = await readDocx(data)
  else if (starts(data, 0xd0, 0xcf, 0x11, 0xe0))
    throw new UnreadableFile(
      holds(data, "EncryptedPackage")
        ? "This file is locked with a password. In Word, take the password off under File > Info > Protect Document, save it, and add it again."
        : "This is an old kind of Office file. Open it in Word or Google Docs, save it as .docx or as a PDF, and add that."
    )
  else
    throw new UnreadableFile(
      "Only PDF and Word files (.docx) can be added. Save this one as a PDF, and add that."
    )
  if (read.kind === "docx") watch.onPages?.(read.pages.length)
  if (!read.pages.some(({ blocks }) => blocks.length))
    throw new UnreadableFile("There is no text in this file.")
  return read
}
