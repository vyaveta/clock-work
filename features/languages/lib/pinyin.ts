/** Pinyin: how Mandarin is written in our letters. A word is kept with a space between its syllables: "xué xí". */
import type { Piece } from "../types"

/** The marks of the first four tones. A syllable without one is light. */
const MARKS = ["\u0304", "\u0301", "\u030c", "\u0300"]
const ANY_MARK = /[\u0304\u0301\u030c\u0300]/g

export type Tone = 1 | 2 | 3 | 4 | 5

export const syllablesOf = (reading: string) =>
  reading.split(/\s+/).filter(Boolean)

/** 1 to 4, or 5 for a light syllable. */
export function toneOf(syllable: string): Tone {
  const apart = syllable.normalize("NFD")
  const at = MARKS.findIndex((mark) => apart.includes(mark))
  return (at < 0 ? 5 : at + 1) as Tone
}

/** "xué" without its tone is "xue". The dots of ü stay. */
export const toneless = (text: string) =>
  text.normalize("NFD").replace(ANY_MARK, "").normalize("NFC")

/** A syllable with another tone, its mark where it belongs: on the a or e, on the o of "ou", else the last vowel. */
export function withTone(syllable: string, tone: Tone): string {
  const plain = toneless(syllable)
  if (tone === 5) return plain
  const at =
    [/[ae]/i, /o(?=u)/i]
      .map((vowel) => plain.search(vowel))
      .find((i) => i >= 0) ??
    [...plain].findLastIndex((letter) => /[iouü]/i.test(letter))
  if (at < 0) return plain
  return (
    plain.slice(0, at) +
    (plain[at] + MARKS[tone - 1]).normalize("NFC") +
    plain.slice(at + 1)
  )
}

/** As one word: "xuéxí", and "nǚ'ér" where it could be split in the wrong place. */
export const joined = (reading: string) =>
  syllablesOf(reading).reduce(
    (word, syllable) =>
      word + (word && /^[aeo]/i.test(toneless(syllable)) ? "'" : "") + syllable,
    ""
  )

/** What someone typed as pinyin, with marks for numbers: "xue2 xi2", "nv3" and "lu:4" are fine too. */
export const typedPinyin = (text: string) =>
  text
    .normalize("NFC")
    .toLowerCase()
    .replace(/u:|v/g, "ü")
    .replace(/([a-zü]+)([1-5])/g, (_, letters: string, tone: string) =>
      withTone(letters, Number(tone) as Tone)
    )
    .replace(/[\s'’\-.,!?。，！？]/g, "")

const HAN = /\p{Script=Han}/u
export const hasHan = (text: string) => HAN.test(text)

/** A Chinese word with a syllable above each character. */
export function piecesOf(text: string, reading: string): Piece[] {
  const letters = [...text]
  const syllables = syllablesOf(reading)
  const characters = letters.filter((letter) => HAN.test(letter)).length
  if (!syllables.length) return [[text]]
  if (characters !== syllables.length) return [[text, joined(reading)]]
  let at = 0
  return letters.map((letter) =>
    HAN.test(letter) ? [letter, syllables[at++]] : [letter]
  )
}

/** The readings of some pieces, a syllable each. */
export const soundsOf = (pieces: Piece[]) =>
  pieces.flatMap(([, reading]) => (reading ? syllablesOf(reading) : []))

/**
 * How it sounds in a sentence, where a few tones change: the first of two third tones becomes a second (nǐ hǎo is said
 * "ní hǎo"), and 不 and 一 go by what follows them.
 */
export function asSpoken(pieces: Piece[]): Piece[] {
  const said = [...pieces]
  // From the end: of three third tones, the first two change.
  for (let at = said.length - 2; at >= 0; at--) {
    const [text, reading] = said[at]
    const next = said[at + 1][1]
    if (!reading || !next || reading.includes(" ") || next.includes(" "))
      continue
    const after = toneOf(next)
    if (text === "不" && after === 4) said[at] = [text, "bú"]
    // On its own, and counting (第一), it stays as it is.
    else if (text === "一" && after !== 5 && said[at - 1]?.[0] !== "第")
      said[at] = [text, after === 4 ? "yí" : "yì"]
    else if (toneOf(reading) === 3 && toneOf(pieces[at + 1][1]!) === 3)
      said[at] = [text, withTone(reading, 2)]
  }
  return said
}
