/** Cutting a sentence into its words, also in writing that has no spaces. */
import type { Phrase, Piece, Sentence } from "../types"
import { NO_SPACES } from "./answers"

export type Token = { text: string; start: number; word: boolean }

export function tokensOf(text: string, language: string): Token[] {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl)
    return Array.from(
      new Intl.Segmenter(language, { granularity: "word" }).segment(text),
      ({ segment, index, isWordLike }) => ({
        text: segment,
        start: index,
        word: Boolean(isWordLike),
      })
    )
  return Array.from(
    text.matchAll(/[\p{L}\p{M}\p{N}'’]+|[^\p{L}\p{M}\p{N}'’]+/gu),
    ({ 0: part, index }) => ({
      text: part,
      start: index,
      word: /[\p{L}\p{N}]/u.test(part),
    })
  )
}

/** The same for a sentence, whose words may have been found before. */
export function tokensIn(
  { text, words }: Pick<Sentence, "text" | "words">,
  language: string
): Token[] {
  if (!words) return tokensOf(text, language)
  let start = 0
  return words.map((part) => {
    start += part.length
    return {
      text: part,
      start: start - part.length,
      word: /[\p{L}\p{N}]/u.test(part),
    }
  })
}

/** A text word by word, each with the readings that belong above it. `word` is off for what is between them. */
export function inWords(
  { text, pieces, words }: Pick<Phrase, "text" | "pieces" | "words">,
  language: string
): { text: string; word: boolean; pieces: Piece[] }[] {
  let at = 0
  const placed = pieces.map((piece) => {
    const start = at
    at += piece[0].length
    return { piece, start, end: at }
  })
  return tokensIn({ text, words }, language).map((token) => {
    const end = token.start + token.text.length
    return {
      text: token.text,
      word: token.word,
      pieces: placed
        .filter((one) => one.start < end && one.end > token.start)
        .map(({ piece, start }) =>
          // Only plain text goes on over several words.
          piece[1]
            ? piece
            : [piece[0].slice(Math.max(0, token.start - start), end - start)]
        ),
    }
  })
}

const KANA_FIRST = /^\p{Script=Hiragana}/u
const KANA_LAST = /\p{Script=Hiragana}$/u
/** Particles that end a phrase, and what can come after one within the same phrase. */
const ENDS_PHRASE = /^(は|が|を|に|へ|で|と|も|の|から|まで)$/
const GOES_ON =
  /^(は|が|を|に|へ|で|と|も|の|か|よ|ね|な|だ|です|だけ|から|まで|より|って)$/

/**
 * Japanese in phrases: 友達と | 映画を | 見ました. The browser cuts its verbs to pieces, 見|ま|した, and a particle alone is
 * nothing to put in its place.
 */
export function phrasesOf(tokens: Token[]): Token[] {
  const phrases: Token[] = []
  tokens.forEach((token, index) => {
    const before = tokens[index - 1]
    const starts = () => {
      if (!before?.word || !token.word) return true
      if (KANA_FIRST.test(token.text))
        return (
          ENDS_PHRASE.test(before.text) &&
          !GOES_ON.test(token.text) &&
          // でした and でしょう
          !(before.text === "で" && token.text.startsWith("し"))
        )
      // 7時, and 手伝う, which the browser doesn't know.
      const torn =
        /\p{N}$/u.test(before.text) ||
        (before.text.length === 1 && token.text.length === 1)
      return KANA_LAST.test(before.text) || !torn
    }
    if (starts()) phrases.push({ ...token })
    else phrases[phrases.length - 1].text += token.text
  })
  return phrases
}

/** What can follow a Japanese word without being its ending: 話が is 話, and 話せる is not. */
const AFTER_WORD =
  /^(は|が|を|に|へ|で|と|も|の|や|か|よ|ね|な|ぞ|わ|さ|から|まで|より|だけ|しか|ほど|など|って|だ|です|でし|じゃ|ある|あり|いる|いい|くだ|よう|そう|する|した|しま)/
const isTorn = (word: string, next: Token | undefined) =>
  /\p{Script=Han}$/u.test(word) &&
  next !== undefined &&
  KANA_FIRST.test(next.text) &&
  !AFTER_WORD.test(next.text)

/** Where a word stands in a sentence as a word of its own. -1: nowhere. */
export function placeOf(
  sentence: Pick<Sentence, "text" | "words">,
  word: string,
  language: string
) {
  const wanted = word.toLowerCase()
  const text = sentence.text.toLowerCase()
  const tokens = tokensIn(sentence, language)
  const starts = new Map(tokens.map((token) => [token.start, token]))
  for (
    let at = text.indexOf(wanted);
    at >= 0;
    at = text.indexOf(wanted, at + 1)
  ) {
    const end = at + wanted.length
    if (
      starts.has(at) &&
      (end === text.length || starts.has(end)) &&
      !(language.startsWith("ja") && isTorn(wanted, starts.get(end)))
    )
      return at
  }
  return -1
}

/** A sentence with the word it is an example of marked in it. */
export function marked(
  sentence: Pick<Sentence, "text" | "pieces" | "words">,
  word: string,
  language: string
): { piece: Piece; hit: boolean }[] {
  const { text: whole, pieces = [[whole]] } = sentence
  const own = placeOf(sentence, word, language)
  const start = own < 0 && NO_SPACES.test(word) ? whole.indexOf(word) : own
  const end = start + word.length
  let at = 0
  return pieces.flatMap(([text, reading]) => {
    const from = at
    at += text.length
    if (start < 0 || at <= start || from >= end)
      return [{ piece: [text, reading] as Piece, hit: false }]
    // A sign can't be cut in two when its reading stands above it.
    if (reading) return [{ piece: [text, reading] as Piece, hit: true }]
    const cuts = [
      0,
      Math.max(0, start - from),
      Math.min(text.length, end - from),
    ]
    return [
      { piece: [text.slice(cuts[0], cuts[1])] as Piece, hit: false },
      { piece: [text.slice(cuts[1], cuts[2])] as Piece, hit: true },
      { piece: [text.slice(cuts[2])] as Piece, hit: false },
    ].filter(({ piece }) => piece[0])
  })
}

/** The names that half of the example sentences are about. */
const NAMES =
  /^(tom|tomu|toma|tomi|mary|maria|marie|john|sami|layla|ziri|yanni|bill|boston|australia|tatoeba)$/i

/**
 * The words of some sentences, the most common first. Those that come up only once are left out, as they may be names or
 * mistakes. A word with a capital inside a sentence keeps it, as nouns do in some languages.
 */
export function countWords(sentences: string[], language: string): string[] {
  const counts = new Map<string, { times: number; written: string }>()
  for (const sentence of sentences) {
    let first = true
    for (const { text, word } of tokensOf(sentence, language)) {
      if (!word) continue
      const small = text.toLowerCase()
      if (!/\d/.test(text) && !NAMES.test(text)) {
        const known = counts.get(small)
        counts.set(small, {
          times: (known?.times ?? 0) + 1,
          written: known?.written ?? (first ? small : text),
        })
        // The first word of a sentence has a capital whatever it is.
        if (!first) counts.get(small)!.written = text
      }
      first = false
    }
  }
  return [...counts.values()]
    .filter(({ times }) => times > 1)
    .sort((a, b) => b.times - a.times)
    .slice(0, 3000)
    .map(({ written }) => written)
}
