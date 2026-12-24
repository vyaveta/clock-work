import "server-only"
import { scriptOf, type Language } from "../lib/catalog"
import type { Sentence, Word } from "../types"

/**
 * Examples for the words that Mandarin starts with, chosen from Tatoeba ahead. Looking them up takes a few seconds for
 * every word, and a beginner would wait for them with each new card. Words that Tatoeba has next to nothing for got a few
 * of our own.
 */

type Line = [
  /** Its number at Tatoeba. Below zero for our own. */
  id: number,
  /** Who wrote it there. Empty for our own. */
  by: string,
  simplified: string,
  /** Empty when it is written the same. */
  traditional: string,
  english: string,
]

let lines: Promise<Record<string, Line[]>> | undefined

const read = () =>
  (lines ??= import("../data/examples-cmn.json").then(
    (data) => data.default as unknown as Record<string, Line[]>
  ))

/** The examples there are for some words, by the word. */
export async function examplesAhead(
  language: Language,
  words: Pick<Word, "text" | "other">[]
): Promise<Map<string, Sentence[]>> {
  const known = await read()
  const traditional = scriptOf(language) === "Hant"
  const found = new Map<string, Sentence[]>()
  for (const { text: word, other } of words) {
    // They are listed in simplified characters, which are the other ones here.
    const name = (traditional && other) || word
    if (!Object.hasOwn(known, name) || !known[name].length) continue
    found.set(
      word,
      known[name].map(([id, by, simplified, traditionally, translation]) => ({
        id,
        text: (traditional && traditionally) || simplified,
        translation,
        by,
      }))
    )
  }
  return found
}
