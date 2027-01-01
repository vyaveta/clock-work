/**
 * The Markdown of the files in documentation/, as plain data that is drawn as React elements, never as HTML. Unlike the
 * one for an AI's lessons (features/learning/lib/markdown.ts), it has lists in lists, links between the files and an
 * id for every heading.
 */

export type Inline =
  | { type: "text" | "code"; text: string }
  | { type: "bold" | "italic"; inline: Inline[] }
  | { type: "link"; href: string; inline: Inline[] }

export type Block =
  | { type: "heading"; level: number; id: string; inline: Inline[] }
  | { type: "paragraph" | "quote"; inline: Inline[] }
  | { type: "list"; ordered: boolean; start: number; items: Block[][] }
  | { type: "table"; head: Inline[][]; rows: Inline[][][] }
  | { type: "code"; text: string }
  | { type: "rule" }

// Code first, so that * and [ inside it stay as they are.
const INLINE =
  /(`+)(.+?)\1(?!`)|\*\*(.+?)\*\*(?!\*)|\*(?!\s)([^*]+?)(?<!\s)\*|\[((?:[^[\]]|\[[^\]]*\])+)\]\(((?:[^()\s]|\([^()\s]*\))+)\)/g

export function parseInline(source: string): Inline[] {
  const parts: Inline[] = []
  let last = 0
  for (const match of source.matchAll(INLINE)) {
    if (match.index > last)
      parts.push({ type: "text", text: source.slice(last, match.index) })
    const [whole, , code, bold, italic, label, href] = match
    if (code !== undefined) parts.push({ type: "code", text: code.trim() })
    else if (bold !== undefined)
      parts.push({ type: "bold", inline: parseInline(bold) })
    else if (italic !== undefined)
      parts.push({ type: "italic", inline: parseInline(italic) })
    else parts.push({ type: "link", href, inline: parseInline(label) })
    last = match.index + whole.length
  }
  if (last < source.length)
    parts.push({ type: "text", text: source.slice(last) })
  return parts
}

export const textOf = (inline: Inline[]): string =>
  inline
    .map((part) => ("text" in part ? part.text : textOf(part.inline)))
    .join("")

/** The id GitHub gives a heading, as the links between the files use those. */
export const slugOf = (text: string) =>
  text
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/\s/g, "-")

const ITEM = /^(\s*)([-*+]|(\d{1,3})[.)])\s+(.*)$/
const HEADING = /^(#{1,6})\s+(.*?)\s*#*$/
const FENCE = /^(\s*)(```+|~~~+)/
const ROW = /^\s*\|.*\|\s*$/
const TABLE_RULE = /^\s*\|[\s:|-]+\|\s*$/
const LINE = /^\s*([-*_])(?:\s*\1){2,}\s*$/

/** A "|" in code, or after a backslash, doesn't end a cell. */
function cells(line: string): Inline[][] {
  const found: string[] = [""]
  let code = false
  const inside = line.trim().slice(1, -1)
  for (let at = 0; at < inside.length; at++) {
    if (inside[at] === "\\" && inside[at + 1] === "|") {
      found[found.length - 1] += "|"
      at++
    } else if (inside[at] === "|" && !code) found.push("")
    else {
      if (inside[at] === "`") code = !code
      found[found.length - 1] += inside[at]
    }
  }
  return found.map((cell) => parseInline(cell.trim()))
}

const indentOf = (line: string) => /^\s*/.exec(line)![0].length

function parseLines(lines: string[], ids: Map<string, number>): Block[] {
  const blocks: Block[] = []
  let paragraph: string[] = []
  const flush = () => {
    if (paragraph.length)
      blocks.push({
        type: "paragraph",
        inline: parseInline(paragraph.join(" ")),
      })
    paragraph = []
  }
  for (let at = 0; at < lines.length; at++) {
    const line = lines[at]
    const fence = FENCE.exec(line)
    if (fence) {
      flush()
      const code: string[] = []
      while (++at < lines.length && !lines[at].trim().startsWith(fence[2]))
        code.push(
          lines[at].slice(Math.min(fence[1].length, indentOf(lines[at])))
        )
      blocks.push({ type: "code", text: code.join("\n") })
      continue
    }
    if (!line.trim()) {
      flush()
      continue
    }
    const heading = HEADING.exec(line)
    if (heading) {
      flush()
      const inline = parseInline(heading[2])
      const slug = slugOf(textOf(inline))
      const before = ids.get(slug) ?? 0
      ids.set(slug, before + 1)
      blocks.push({
        type: "heading",
        level: heading[1].length,
        id: before ? `${slug}-${before}` : slug,
        inline,
      })
      continue
    }
    if (LINE.test(line)) {
      flush()
      blocks.push({ type: "rule" })
      continue
    }
    if (ROW.test(line) && TABLE_RULE.test(lines[at + 1] ?? "")) {
      flush()
      const head = cells(line)
      const rows: Inline[][][] = []
      at++
      while (ROW.test(lines[at + 1] ?? "")) rows.push(cells(lines[++at]))
      blocks.push({ type: "table", head, rows })
      continue
    }
    if (/^\s*>/.test(line)) {
      flush()
      const quote = [line]
      while (/^\s*>/.test(lines[at + 1] ?? "")) quote.push(lines[++at])
      blocks.push({
        type: "quote",
        inline: parseInline(
          quote.map((one) => one.replace(/^\s*>\s?/, "")).join(" ")
        ),
      })
      continue
    }
    const item = ITEM.exec(line)
    if (item) {
      flush()
      const indent = item[1].length
      const ordered = item[3] !== undefined
      const items: string[][] = [[item[4]]]
      while (at + 1 < lines.length) {
        const next = lines[at + 1]
        if (!next.trim()) {
          // An empty line ends the list, unless it goes on after it.
          const after = lines.slice(at + 2).find((one) => one.trim())
          const goesOn =
            after !== undefined &&
            (indentOf(after) > indent ||
              (indentOf(after) === indent &&
                (ITEM.exec(after)?.[3] !== undefined) === ordered &&
                ITEM.test(after)))
          if (!goesOn) break
          items.at(-1)!.push("")
          at++
          continue
        }
        const another = ITEM.exec(next)
        if (another && another[1].length <= indent) {
          if (
            another[1].length < indent ||
            (another[3] !== undefined) !== ordered
          )
            break
          items.push([another[4]])
        } else if (indentOf(next) > indent)
          items
            .at(-1)!
            .push(
              next.slice(Math.min(indentOf(next), indent + (ordered ? 3 : 2)))
            )
        else if (HEADING.test(next) || ROW.test(next) || FENCE.test(next)) break
        else items.at(-1)!.push(next)
        at++
      }
      blocks.push({
        type: "list",
        ordered,
        start: Number(item[3] ?? 1),
        items: items.map((one) => parseLines(one, ids)),
      })
      continue
    }
    paragraph.push(line.trim())
  }
  flush()
  return blocks
}

export const parseMarkdown = (source: string): Block[] =>
  parseLines(source.replace(/\r\n?/g, "\n").split("\n"), new Map())
