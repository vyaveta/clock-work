/** Reading examples from Tatoeba, a collection of sentences and translations by volunteers. */
import type { Piece, Sentence, Word } from "../types"
import { NO_SPACES } from "./answers"
import { hasHan, withTone, type Tone } from "./pinyin"
import { placeOf, tokensOf } from "./tokens"
import { glosses } from "./word-list"

type Transcription = {
  script?: string | null
  text?: string
  type?: string
  needsReview?: boolean
}
type Item = {
  id?: number
  text?: string
  script?: string | null
  license?: string | null
  owner?: string | null
  is_direct?: boolean
  transcriptions?: Transcription[]
  translations?: Item[]
}
export type Tatoeba = {
  data?: Item[]
  paging?: { total?: number; has_next?: boolean; next?: string | null }
}

/** Anyone can add a sentence. These aren't for a lesson. */
const UNWANTED =
  /\b(fuck\w*|shit\w*|bitch\w*|cunts?|dicks?|cocks?|puss(y|ies)|whores?|sluts?|rap(e|ed|ist)|porn\w*|sex\w*|naked|nigg\w*|fag\w*|suicide|kill(s|ed|ing)? (my|him|her|your|them)sel\w+|nazis?|hitler|penis\w*|vaginas?|boobs?|tits?|asshole\w*|jerk(ing)? off|orgasm\w*)\b/i

/** "[食|た]べる" with た above 食. With a reading for each sign, each gets its own: "[日本|に|ほん]". */
export function furigana(text: string): Piece[] {
  const pieces: Piece[] = []
  for (const part of text.match(/\[[^\]]*\]|[^[]+/g) ?? []) {
    const [signs, ...readings] = part.startsWith("[")
      ? part.slice(1, -1).split("|")
      : [part]
    const letters = [...signs]
    if (!readings.length) pieces.push([signs])
    else if (readings.length === letters.length)
      letters.forEach((letter, at) =>
        pieces.push(readings[at] ? [letter, readings[at]] : [letter])
      )
    else pieces.push([signs, readings.join("")])
  }
  return pieces
}

/** "Nin2 xue2xi2 ma5?" above the characters it belongs to. Null when they don't match one to one. */
export function numberedPieces(text: string, numbered: string): Piece[] | null {
  const syllables = Array.from(
    numbered.matchAll(/([A-Za-zü:]+?)([1-5])/g),
    ([, letters, tone]) =>
      withTone(letters.toLowerCase().replace(/u:/g, "ü"), Number(tone) as Tone)
  )
  const letters = [...text]
  if (letters.filter(hasHan).length !== syllables.length) return null
  let at = 0
  return letters.map((letter) =>
    hasHan(letter) ? [letter, syllables[at++]] : [letter]
  )
}

/** What is known about the sentences of a language. */
export type Judge = {
  /** The words of a sentence, and what is between them. */
  words: (text: string) => string[]
  /** How hard its words are. 0: all of them are easy. */
  hardness: (text: string) => number
}

/** How much a word stands in the way of understanding, by its place among the words of a language. */
const rarity = (place = Infinity) =>
  place < 1000 ? 0 : place < 2500 ? 1 : place < 5000 ? 2 : place < 8000 ? 3 : 4

/** Judges by how common the words are. `list`: those of the language, the most common first. */
export function judgeByList(list: string[], speech: string): Judge {
  const places = new Map<string, number>()
  list.forEach((word, place) => {
    const small = word.toLowerCase()
    if (!places.has(small)) places.set(small, place)
  })
  const hard = (token: string) => {
    if (/\p{N}/u.test(token)) return 0
    const word = token.toLowerCase().replace(/’/g, "'")
    const whole = rarity(places.get(word))
    // "L'addition" is no harder than addition.
    const parts = word.split("'").filter((part) => part.length > 1)
    if (!whole || parts.length < 1 || !word.includes("'")) return whole
    const each = parts.map((part) =>
      rarity(places.get(part) ?? places.get(`${part}'`))
    )
    return Math.min(whole, Math.max(...each))
  }
  return {
    words: (text) => tokensOf(text, speech).map((token) => token.text),
    hardness: (text) =>
      tokensOf(text, speech).reduce(
        (sum, token) => sum + (token.word ? hard(token.text) : 0),
        0
      ),
  }
}

/**
 * Judges by the signs: those that come up in the words of someone's level are known, and the others are as hard as their
 * level is far. Japanese verbs change too much to go by the words. `levels`: the words of each, the easiest first.
 */
export function judgeBySigns(
  levels: string[][],
  level: number,
  speech: string
): Judge {
  const known = new Map<string, number>()
  levels.forEach((words, index) => {
    for (const sign of words.join(""))
      if (hasHan(sign) && !known.has(sign)) known.set(sign, index)
  })
  return {
    words: (text) => tokensOf(text, speech).map((token) => token.text),
    hardness: (text) =>
      [...new Set(text)]
        .filter(hasHan)
        .reduce(
          (sum, sign) =>
            sum + Math.max(0, (known.get(sign) ?? levels.length) - level),
          0
        ),
  }
}

/** Something that says one of these in English: "eat" is in "He is eating". */
const saying = (meanings: string[]) => {
  const words = meanings
    .slice(0, 3)
    .flatMap(glosses)
    .filter((gloss) => /^[a-z][a-z' -]*$/.test(gloss))
    .map((gloss) => `${gloss.replace(/e$/, "")}(e|e?s|e?d|ing)?`)
  return words.length ? new RegExp(`\\b(${words.join("|")})\\b`, "i") : /^/
}

/**
 * The sentences in an answer, the best first. `speech`: the language as the browser knows it. `script`: the kind of
 * Chinese characters that is wanted.
 */
export function readSentences(
  { data = [] }: Tatoeba,
  {
    word,
    speech,
    count,
    script,
    translated = true,
    judge,
  }: {
    word: Pick<Word, "text" | "meanings">
    speech: string
    count: number
    script?: "Hans" | "Hant"
    /** Off for English, which needs no translation. */
    translated?: boolean
    judge?: Judge
  }
): Sentence[] {
  const found = data.flatMap((item): Sentence[] => {
    const { id, owner, transcriptions = [], translations = [] } = item
    // The others can't be passed on.
    if (!id || !item.text || !/^CC(0| BY 2\.0)/.test(item.license ?? ""))
      return []
    const english =
      translations.find(({ is_direct }) => is_direct) ?? translations[0]
    const translation = english?.text?.trim() ?? ""
    if (translated && !translation) return []
    const other =
      script && item.script && item.script !== script
        ? transcriptions.find((form) => form.script === script)?.text
        : undefined
    const text = (other ?? item.text).trim()
    if (UNWANTED.test(translation) || UNWANTED.test(text)) return []

    const kana = transcriptions.find((form) => form.script === "Hrkt")?.text
    // Readings made by a machine are done better here. The ones somebody checked are the best there are.
    const checked = transcriptions.find(
      (form) => form.script === "Latn" && form.needsReview === false
    )?.text
    const pieces = kana
      ? furigana(kana)
      : script && checked
        ? numberedPieces(text, checked)
        : null
    return [
      {
        id,
        text,
        ...(pieces ? { pieces } : {}),
        translation: translated ? translation : "",
        by: owner ?? "Tatoeba",
      },
    ]
  })
  const tight = NO_SPACES.test(word.text)
  // A sign says as much as a few letters.
  const best = /[\p{Script=Han}\p{Script=Hiragana}]/u.test(word.text) ? 9 : 20
  const meant = saying(word.meanings)
  /** What makes one a worse example than another. */
  const faults = ({ text, translation }: Sentence) =>
    // 不 is in 对不起 as well, but that says nothing about it.
    (placeOf({ text, words: judge?.words(text) }, word.text, speech) >= 0
      ? 0
      : text.toLowerCase().includes(word.text.toLowerCase())
        ? 15
        : 100) +
    // A story is as little use as a stump.
    Math.abs([...text].length - best) / 4 +
    (/["“”«»„「」『』]|''|\s[-–—]\s|[.。…·]{3,}/.test(text) ? 8 : 0) +
    // Tom is an old friend, but Facebook teaches nobody Chinese.
    (tight ? (text.match(/\b(?!Tom\b)[a-z]{2,}/gi)?.length ?? 0) * 4 : 0) +
    // It may be there in another of its meanings.
    (translated && !meant.test(translation) ? 4 : 0) +
    (judge?.hardness(text) ?? 0)
  const seen = new Set<string>()
  return found
    .map((sentence) => ({ sentence, score: faults(sentence) }))
    .sort((a, b) => a.score - b.score)
    .map(({ sentence }) => sentence)
    .filter(({ text, translation }) => {
      const same = [text, translation]
        .filter(Boolean)
        .map((part) => part.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""))
      if (same.some((part) => seen.has(part))) return false
      same.forEach((part) => seen.add(part))
      return true
    })
    .slice(0, count)
}

/** What to search for: the word as it is, or with `exact` off its other forms too. */
export function searchFor(word: string, exact = true): string {
  const words = word
    .replace(/[^\p{L}\p{M}\p{N}'’]+/gu, " ")
    .trim()
    .split(" ")
  if (NO_SPACES.test(word)) return `"${words.join("")}"`
  const marked = words.map((one) => (exact ? `=${one}` : one)).join(" ")
  return words.length > 1 ? `"${marked}"` : marked
}

export const sentencePage = (id: number) =>
  `https://tatoeba.org/en/sentences/show/${id}`
