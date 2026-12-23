/**
 * Cutting a document into passages: pieces small enough to find exactly what a question is about, and large enough to
 * make sense alone. Each stays on one page, so an answer can say where it comes from.
 */
import type { ReadDocument, Section } from "./document"

export type Passage = {
  /** Its place in the document, from 0. */
  position: number
  page: number
  /** The heading it stands under. Empty when there is none. */
  heading: string
  content: string
}

/** The size to aim for, in characters: about 250 words. */
const AIM = 1200
const MOST = 1600
/** Less than this doesn't make a passage of its own. */
const LEAST = 300

/** Where a long text can be cut before `limit`: after a line or a sentence, else at a comma, else at a space. */
function cutAt(text: string, limit: number): number {
  const window = text.slice(0, limit)
  const last = (pattern: RegExp) => {
    let at = 0
    for (const match of window.matchAll(pattern))
      at = match.index + match[0].length
    return at
  }
  const early = limit * 0.4
  for (const pattern of [
    /\n/g,
    /[.!?…。！？]["')\]”’]*(?:\s|(?<=[。！？]))/g,
    /[,;:、，；]\s?/g,
    /\s/g,
  ]) {
    const at = last(pattern)
    if (at > early) return at
  }
  return limit
}

/** A text in parts of at most `MOST`, without a tiny one at the end. */
function split(text: string): string[] {
  const parts: string[] = []
  let left = text
  while (left.length > MOST) {
    // Too long for one, too short for two full ones: in the middle.
    const at = cutAt(left, left.length < MOST + AIM ? left.length * 0.6 : AIM)
    parts.push(left.slice(0, at).trimEnd())
    left = left.slice(at).replace(/^\s+/, "")
  }
  if (left.trim()) parts.push(left)
  return parts
}

export function cutPassages({
  pages,
  sections,
}: Pick<ReadDocument, "pages" | "sections">): Passage[] {
  const passages: Passage[] = []
  let heading = ""
  for (const { number, blocks } of pages) {
    // The file's own table of contents may know a heading that doesn't look like one on the page.
    if (!blocks.some(({ level }) => level)) {
      const named = sections.find((section) => section.page === number)
      if (named) heading = named.title
    }
    let text = ""
    let under = heading
    const first = passages.length
    const close = () => {
      const content = text.trim()
      text = ""
      if (!content) return
      const before = passages.at(-1)
      // What is left at the end of a page goes with what stands before it.
      if (
        content.length < LEAST &&
        before &&
        passages.length > first &&
        before.content.length + content.length < MOST
      )
        before.content += `\n\n${content}`
      else
        passages.push({
          position: passages.length,
          page: number,
          heading: under.slice(0, 200),
          content,
        })
    }
    for (const block of blocks) {
      if (block.level) {
        if (text.length >= LEAST) close()
        heading = block.text
        if (!text) under = heading
      }
      for (const part of split(block.text)) {
        if (text && text.length + part.length > (block.head ? MOST : AIM + 200))
          close()
        if (!text) {
          under = heading
          // Further down a table, the names of its columns come along.
          if (block.head && block.head !== part && block.head.length < 400)
            text = `${block.head}\n`
        }
        text += text && !text.endsWith("\n") ? (block.head ? "\n" : "\n\n") : ""
        text += part
      }
    }
    close()
  }
  return passages
}

/** The headings, as an AI and a person can read them. Long ones are cut to what is highest up. */
export function outlineText(sections: Section[], room: number): string {
  for (let deepest = 6; deepest > 0; deepest--) {
    const text = sections
      .filter(({ level }) => level <= deepest)
      .map(
        ({ title, page, level }) =>
          `${"  ".repeat(Math.max(0, level - 1))}${title} (p. ${page})`
      )
      .join("\n")
    if (text.length <= room) return text
    if (deepest === 1) return text.slice(0, room)
  }
  return ""
}
