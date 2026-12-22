/**
 * The bit of Markdown an AI writes lessons in: headings, paragraphs, lists, quotes, tables, code, bold, italic and
 * links. It is parsed into plain data and drawn as React elements, so nothing in it is ever run as HTML.
 */

export type Inline =
  | { type: "text" | "bold" | "italic" | "code"; text: string }
  | { type: "link"; text: string; href: string }

export type Block =
  | { type: "heading"; level: 2 | 3 | 4; inline: Inline[] }
  | { type: "paragraph"; inline: Inline[] }
  | { type: "quote"; inline: Inline[] }
  | { type: "list"; ordered: boolean; items: Inline[][] }
  | { type: "table"; head: Inline[][]; rows: Inline[][][] }
  | { type: "code"; language: string; text: string }

// Code first, so that * and [ inside it stay as they are. Italic needs a non-space next to each star,
// and links must be web addresses.
const INLINE =
  /`([^`]+)`|\*\*(.+?)\*\*|\*(?!\s)([^*]+?)(?<!\s)\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g

export function parseInline(source: string): Inline[] {
  const parts: Inline[] = []
  let last = 0
  for (const match of source.matchAll(INLINE)) {
    if (match.index > last)
      parts.push({ type: "text", text: source.slice(last, match.index) })
    const [whole, code, bold, italic, label, href] = match
    if (code !== undefined) parts.push({ type: "code", text: code })
    else if (bold !== undefined) parts.push({ type: "bold", text: bold })
    else if (italic !== undefined) parts.push({ type: "italic", text: italic })
    else parts.push({ type: "link", text: label, href })
    last = match.index + whole.length
  }
  if (last < source.length)
    parts.push({ type: "text", text: source.slice(last) })
  return parts
}

const LIST_ITEM = /^\s*(?:[-*+]|(\d{1,3})[.)])\s+(.*)$/
const HEADING = /^(#{1,4})\s+(.*?)\s*#*$/
const FENCE = /^\s*(```|~~~)\s*([\w+#.-]*)/
const TABLE_ROW = /^\s*\|.*\|\s*$/
const TABLE_RULE = /^\s*\|[\s:|-]+\|\s*$/

const cells = (line: string) =>
  line
    .trim()
    .slice(1, -1)
    .split("|")
    .map((cell) => parseInline(cell.trim()))

export function parseMarkdown(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n")
  const blocks: Block[] = []
  let paragraph: string[] = []

  const flush = () => {
    if (!paragraph.length) return
    blocks.push({ type: "paragraph", inline: parseInline(paragraph.join(" ")) })
    paragraph = []
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const fence = line.match(FENCE)
    if (fence) {
      flush()
      const code: string[] = []
      // An unclosed fence runs to the end, as Markdown does.
      for (i++; i < lines.length && !lines[i].trim().startsWith(fence[1]); i++)
        code.push(lines[i])
      blocks.push({ type: "code", language: fence[2], text: code.join("\n") })
      continue
    }
    if (!line.trim()) {
      flush()
      continue
    }
    const heading = line.match(HEADING)
    if (heading) {
      flush()
      // A lesson sits under the page's own headings, so "#" starts at the second level.
      const level = Math.min(4, Math.max(2, heading[1].length + 1)) as 2 | 3 | 4
      blocks.push({ type: "heading", level, inline: parseInline(heading[2]) })
      continue
    }
    if (TABLE_ROW.test(line) && TABLE_RULE.test(lines[i + 1] ?? "")) {
      flush()
      const head = cells(line)
      const rows: Inline[][][] = []
      for (i += 2; i < lines.length && TABLE_ROW.test(lines[i]); i++)
        rows.push(cells(lines[i]))
      i--
      blocks.push({ type: "table", head, rows })
      continue
    }
    if (line.startsWith(">")) {
      flush()
      const quote: string[] = []
      for (; i < lines.length && lines[i].startsWith(">"); i++)
        quote.push(lines[i].replace(/^>\s?/, ""))
      i--
      blocks.push({ type: "quote", inline: parseInline(quote.join(" ")) })
      continue
    }
    const item = line.match(LIST_ITEM)
    if (item) {
      flush()
      const ordered = item[1] !== undefined
      const items: string[] = []
      for (; i < lines.length; i++) {
        const next = lines[i].match(LIST_ITEM)
        if (next) items.push(next[2])
        // An indented line continues the item above it.
        else if (/^\s{2,}\S/.test(lines[i]) && !FENCE.test(lines[i]))
          items[items.length - 1] += ` ${lines[i].trim()}`
        else break
      }
      i--
      blocks.push({ type: "list", ordered, items: items.map(parseInline) })
      continue
    }
    paragraph.push(line.trim())
  }
  flush()
  return blocks
}
