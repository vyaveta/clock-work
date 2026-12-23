/** Getting a reply ready to be said aloud. */

/** A written reply as it should be read out: no Markdown, addresses or pictures. */
export function spoken(text: string): string {
  return (
    text
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/`([^`]*)`/g, "$1")
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/https?:\/\/(www\.)?([^\s/)]+)\S*/g, "$2")
      .replace(/(\*\*|__|~~)(.+?)\1/g, "$2")
      .replace(/(^|\s)[*_](\S[^*_]*)[*_](?=[\s.,!?]|$)/g, "$1$2")
      .replace(/^\s{0,3}>\s+/gm, "")
      // A heading is read as a sentence of its own.
      .replace(
        /^[ \t]{0,3}#{1,6}[ \t]+(.*?)[.:;,]?[ \t]*$/gm,
        (_, heading: string) =>
          /[!?…]$/.test(heading) ? heading : `${heading}.`
      )
      // Each line of a list is read as a sentence of its own.
      .replace(/^\s*([-*•]|\d+[.)])\s+(.*?)[.;,]?\s*$/gm, "$2.")
      // So is a line that stands on its own.
      .replace(/([\p{L}\p{N})"”])[ \t]*\n[ \t]*\n/gu, "$1.\n\n")
      .replace(/\s*(→|->|=>)\s*/g, ", then ")
      .replace(/[“”]/g, '"')
      .replace(/\p{Extended_Pictographic}|\uFE0F|\u200D/gu, "")
      .replace(/\s+/g, " ")
      .trim()
  )
}

/** Breaks a text where a reader would pause, into parts of at most `limit` characters. */
export function pieces(text: string, limit: number): string[] {
  const parts: string[] = []
  let left = text.trim()
  while (left.length > limit) {
    const window = left.slice(0, limit + 1)
    // The end of a sentence, else a comma, else a space, else wherever the limit is.
    const at =
      Math.max(
        ...[...window.matchAll(/[.!?…]["')\]]*\s|[。！？]/g)].map(
          (match) => match.index + match[0].length
        ),
        0
      ) ||
      Math.max(
        ...[...window.matchAll(/[,;:]\s/g)].map((match) => match.index + 2),
        0
      ) ||
      window.lastIndexOf(" ") + 1 ||
      limit
    parts.push(left.slice(0, at).trim())
    left = left.slice(at).trim()
  }
  if (left) parts.push(left)
  return parts
}

/** Some languages are written without spaces, so there nothing has to follow the end of a sentence. */
const END = /[.!?…]+["')\]]*(?=\s|$)|[。！？]+/g

/** The dot in "p. 3", "e.g." or "Dr. Miller" ends nothing. */
function isShortForm(before: string, after: string): boolean {
  const word = /(?:^|[^\p{L}\p{N}])(\p{L}{1,6})$/u.exec(before)?.[1]
  return (
    word !== undefined &&
    (word.length === 1 ||
      /^\s+\d/.test(after) ||
      /^(dr|mr|mrs|ms|prof|st|vs)$/i.test(word))
  )
}

/** One sentence at a time, joining the very short ones: "Done. Anything else?" is one breath. */
export function sentences(text: string): string[] {
  const found: string[] = []
  let from = 0
  for (const { index, 0: end } of text.matchAll(END)) {
    const to = index + end.length
    const next = text.slice(to, to + 8)
    if (end === "." && isShortForm(text.slice(from, index), next)) continue
    found.push(text.slice(from, to))
    from = to
  }
  found.push(text.slice(from))
  const joined: string[] = []
  for (const part of found.map((item) => item.trim()).filter(Boolean)) {
    const last = joined.at(-1)
    if (last && last.length < 24) joined[joined.length - 1] = `${last} ${part}`
    else joined.push(part)
  }
  return joined
}

/** A reply cut up the way a service takes it. */
export const partsFor = (
  text: string,
  { limit = 800, bySentence }: { limit?: number; bySentence?: boolean }
) =>
  (bySentence ? sentences(text) : [text])
    .flatMap((part) => pieces(part, limit))
    // A part without a letter or number, like a lone dash, would be an odd noise.
    .filter((part) => /[\p{L}\p{N}]/u.test(part))
