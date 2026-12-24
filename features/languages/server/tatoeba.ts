import "server-only"
import { NO_SPACES } from "../lib/answers"
import { isEnglish, scriptOf, type Language } from "../lib/catalog"
import {
  readSentences,
  searchFor,
  type Judge,
  type Tatoeba,
} from "../lib/sentences"
import { countWords } from "../lib/tokens"
import type { Sentence, Word } from "../types"
import { askJson } from "./web"

/** Examples from Tatoeba, sentences and translations by volunteers. Free and without a key. */

const ask = (query: Record<string, string>, seconds = 20) =>
  askJson<Tatoeba>(
    `https://api.tatoeba.org/v1/sentences?${new URLSearchParams({
      is_unapproved: "no",
      is_orphan: "no",
      ...query,
    })}`,
    seconds
  )

/** How many examples a word gets. */
const COUNT = 4

/**
 * Short sentences with a word in them, the best first. A common word is in thousands: some of them are drawn at random,
 * as those the site thinks the most relevant are hardly more than the word itself.
 */
export async function findSentences(
  language: Language,
  word: Word,
  judge?: Judge
): Promise<Sentence[]> {
  const { text } = word
  const translated = !isEnglish(language)
  const search = async (
    q: string,
    words: string,
    more: Record<string, string> = {}
  ) =>
    readSentences(
      (await ask({
        lang: language.sentences,
        q,
        ...(translated
          ? {
              "trans:lang": "eng",
              "trans:is_direct": "yes",
              "showtrans:lang": "eng",
            }
          : {}),
        sort: "random",
        word_count: words,
        include: "transcriptions",
        limit: "50",
        ...more,
      })) ?? {},
      {
        word,
        speech: language.speech,
        count: COUNT,
        script: scriptOf(language),
        translated,
        judge,
      }
    )

  // Without spaces, it is the characters that are counted.
  const tight = NO_SPACES.test(text)
  const exact = await search(searchFor(text), tight ? "4-10" : "3-6", {
    // By people who grew up with the language, if there are any.
    is_native: "yes",
  })
  if (exact.length > 1) return exact
  // It may only be in longer ones, by others, or in another of its forms.
  const more = await search(searchFor(text, tight), tight ? "2-16" : "2-12")
  const known = new Set(exact.map(({ id }) => id))
  return [...exact, ...more.filter(({ id }) => !known.has(id))].slice(0, COUNT)
}

/** How many sentences are counted, in requests of 500. */
const PAGES = ["2-4", "5-6", "7-8", "9-11"]

/** The words of a language by how often they are used, where nobody has made a list: counted from its sentences. */
export async function commonWords(language: Language): Promise<string[]> {
  const answers = await Promise.all(
    PAGES.map((word_count) =>
      ask(
        {
          lang: language.sentences,
          word_count,
          sort: "created",
          limit: "500",
        },
        30
      )
    )
  )
  return countWords(
    answers.flatMap((answer) =>
      (answer?.data ?? []).flatMap(({ text }) => text ?? [])
    ),
    language.speech
  )
}
