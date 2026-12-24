import "server-only"
import type { Language } from "../lib/catalog"
import { type Dictionary, readEntry } from "../lib/entry"
import { hasHan } from "../lib/pinyin"
import { translationsIn } from "../lib/translations"
import type { Word } from "../types"
import { askJson } from "./web"

/** Meanings from FreeDictionaryAPI.com, which reads them from Wiktionary, and translations. Free and without a key. */

const entryOf = (code: string, text: string) =>
  askJson<Dictionary>(
    `https://freedictionaryapi.com/api/v1/entries/${code}/${encodeURIComponent(text)}`
  )

const capital = (text: string) =>
  text.charAt(0).toLocaleUpperCase() + text.slice(1)

/** Ways to write a word that are worth a try: the lists have no capitals, and German nouns do. */
function spellings(text: string) {
  const small = text.toLocaleLowerCase()
  return hasHan(text) ? [text] : [...new Set([text, capital(small), small])]
}

export type Found = {
  word: Word
  /** Worth learning by itself, not only a piece of grammar. */
  plain: boolean
}

/** A word in the dictionary. For a form, like "goes", it is the word that it belongs to. Null when it isn't there. */
export async function lookUp(
  { dictionary }: Pick<Language, "dictionary">,
  text: string,
  /** How many forms to follow. */
  steps = 2
): Promise<Found | null> {
  for (const spelling of spellings(text)) {
    const data = await entryOf(dictionary, spelling)
    if (!data?.entries?.length) continue
    const reading = readEntry(data, spelling)
    if (reading.kind === "word") return reading
    if (reading.kind === "form" && steps > 0) {
      const base = await lookUp({ dictionary }, reading.of, steps - 1)
      if (base) return base
    }
  }
  return null
}

type Pages = {
  query?: {
    pages?: { revisions?: { slots?: { main?: { content?: string } } }[] }[]
  }
}

/** How to say an English word, the best first: from its page in Wiktionary, and from the longer list of common words. */
export async function fromEnglish(
  language: Pick<Language, "dictionary">,
  english: string
): Promise<string[]> {
  const title = english.trim().toLowerCase().replace(/^to /, "")
  const answer = await askJson<Pages>(
    `https://en.wiktionary.org/w/api.php?${new URLSearchParams({
      action: "query",
      format: "json",
      formatversion: "2",
      prop: "revisions",
      rvprop: "content",
      rvslots: "main",
      titles: `${title}|${title}/translations`,
    })}`
  )
  return translationsIn(
    (answer?.query?.pages ?? [])
      .map(({ revisions }) => revisions?.[0]?.slots?.main?.content ?? "")
      .join("\n"),
    language.dictionary
  )
}
