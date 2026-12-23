/** Small PDF and Word files, made by hand for the tests. */
import { deflateRawSync } from "node:zlib"

const text = new TextEncoder()

/** A zip like the ones Word writes. */
export function zipOf(
  files: Record<string, string>,
  { packed = true } = {}
): Uint8Array<ArrayBuffer> {
  const parts: Uint8Array[] = []
  const list: Uint8Array[] = []
  let at = 0
  for (const [name, content] of Object.entries(files)) {
    const raw = text.encode(content)
    const data = packed ? new Uint8Array(deflateRawSync(raw)) : raw
    const title = text.encode(name)
    const local = new DataView(new ArrayBuffer(30))
    local.setUint32(0, 0x04034b50, true)
    local.setUint16(8, packed ? 8 : 0, true)
    local.setUint32(18, data.length, true)
    local.setUint32(22, raw.length, true)
    local.setUint16(26, title.length, true)
    const entry = new DataView(new ArrayBuffer(46))
    entry.setUint32(0, 0x02014b50, true)
    entry.setUint16(10, packed ? 8 : 0, true)
    entry.setUint32(20, data.length, true)
    entry.setUint32(24, raw.length, true)
    entry.setUint16(28, title.length, true)
    entry.setUint32(42, at, true)
    parts.push(new Uint8Array(local.buffer), title, data)
    list.push(new Uint8Array(entry.buffer), title)
    at += 30 + title.length + data.length
  }
  const size = list.reduce((sum, part) => sum + part.length, 0)
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, Object.keys(files).length, true)
  end.setUint16(10, Object.keys(files).length, true)
  end.setUint32(12, size, true)
  end.setUint32(16, at, true)
  return joined([...parts, ...list, new Uint8Array(end.buffer)])
}

function joined(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const all = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let at = 0
  for (const part of parts) {
    all.set(part, at)
    at += part.length
  }
  return all
}

const NAMES =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"'

/** A Word file with this in its body. */
export const docxOf = (
  body: string,
  more: Record<string, string> = {}
): Uint8Array<ArrayBuffer> =>
  zipOf({
    "[Content_Types].xml": "<Types/>",
    "word/document.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NAMES}><w:body>${body}<w:sectPr><w:pgSz w:w="12240"/></w:sectPr></w:body></w:document>`,
    ...more,
  })

export const paragraph = (words: string, properties = "") =>
  `<w:p>${properties ? `<w:pPr>${properties}</w:pPr>` : ""}<w:r><w:t xml:space="preserve">${words}</w:t></w:r></w:p>`

export type Drawn = {
  text: string
  x: number
  y: number
  size?: number
  /** Helvetica, its bold, or a typewriter's letters. */
  font?: "F1" | "F2" | "F3"
}

/** A PDF that draws these words, page by page. */
export function pdfOf(
  pages: Drawn[][],
  { outline = [] as { title: string; page: number }[] } = {}
): Uint8Array<ArrayBuffer> {
  const objects: string[] = []
  const add = (content: string) => objects.push(content)
  const firstPage = 7
  const pageAt = (index: number) => firstPage + index * 2
  const outlineAt = firstPage + pages.length * 2
  add(
    `<< /Type /Catalog /Pages 2 0 R ${outline.length ? `/Outlines ${outlineAt} 0 R` : ""} >>`
  )
  add(
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, index) => `${pageAt(index)} 0 R`).join(" ")}] >>`
  )
  for (const name of ["Helvetica", "Helvetica-Bold", "Courier"])
    add(
      `<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`
    )
  add("<< >>")
  pages.forEach((page, index) => {
    const drawn = page
      .map(
        ({ text, x, y, size = 11, font = "F1" }) =>
          `BT /${font} ${size} Tf 1 0 0 1 ${x} ${y} Tm (${text.replace(/[\\()]/g, "\\$&")}) Tj ET`
      )
      .join("\n")
    add(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${pageAt(index) + 1} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> >>`
    )
    add(`<< /Length ${drawn.length} >>\nstream\n${drawn}\nendstream`)
  })
  if (outline.length) {
    add(
      `<< /Type /Outlines /First ${outlineAt + 1} 0 R /Last ${outlineAt + outline.length} 0 R /Count ${outline.length} >>`
    )
    outline.forEach(({ title, page }, index) =>
      add(
        `<< /Title (${title}) /Parent ${outlineAt} 0 R /Dest [${pageAt(page - 1)} 0 R /Fit] ${index ? `/Prev ${outlineAt + index} 0 R` : ""} ${index < outline.length - 1 ? `/Next ${outlineAt + index + 2} 0 R` : ""} >>`
      )
    )
  }
  let file = "%PDF-1.4\n"
  const places = objects.map((content, index) => {
    const at = file.length
    file += `${index + 1} 0 obj\n${content}\nendobj\n`
    return at
  })
  const table = file.length
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${places.map((at) => `${String(at).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF`
  return Uint8Array.from(file, (sign) => sign.charCodeAt(0))
}
