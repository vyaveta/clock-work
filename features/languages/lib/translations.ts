/** The translations on the page of an English word in Wiktionary, which is written in its own kind of markup. */
import { unmarked } from "./entry"

/** Languages that are called something else there. */
const CODES: Record<string, string[]> = {
  zh: ["cmn"],
  fa: ["fa-ira", "fa", "pes"],
  nds: ["nds-de", "nds"],
  kmr: ["kmr", "ku"],
  ajp: ["apc", "ajp"],
  nhn: ["nhn", "nci", "nah"],
  qu: ["qu", "quz"],
  tl: ["tl", "fil"],
}

/** Words that are said to be old, rude or only from one place come after the others. */
const LATER =
  /\{\{(q|qualifier|qual|lb|a)\|[^}]*(archaic|dated|obsolete|rare|dialect|regional|poetic|literary|vulgar|slang|humorous)/i

/** The translations into one language, those of the first meaning first. */
export function translationsIn(page: string, code: string): string[] {
  const codes = CODES[code] ?? [code]
  const usual: string[] = []
  const later: string[] = []
  // Each meaning has a table of its own.
  for (const table of page.split("{{trans-top").slice(1)) {
    let count = 0
    for (const part of table.split(/[\n,;](?![^{]*\}\})/))
      for (const [, language, text] of part.matchAll(
        /\{\{tt?\+?\|([a-z-]+)\|((?:\[\[[^\]]*\]\]|[^|{}])+)/g
      )) {
        // Two words for each meaning are enough.
        if (!codes.includes(language) || count >= 2) continue
        const word = unmarked(
          text.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1").trim(),
          code
        )
        if (!word || /^[-*־]|[-־]$/.test(word)) continue
        count++
        ;(LATER.test(part) ? later : usual).push(word)
      }
  }
  return [...new Set([...usual, ...later])].slice(0, 6)
}
