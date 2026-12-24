/** Judging what someone typed or said against what it should have been. */
import type { Piece, Word } from "../types"
import { KANA, romaji, sameSound } from "./kana"
import {
  asSpoken,
  hasHan,
  joined,
  piecesOf,
  soundsOf,
  toneless,
  typedPinyin,
} from "./pinyin"
import { glosses } from "./word-list"

export type Verdict = {
  right: boolean
  /** What to know about an answer that was almost right, or right but for a detail. */
  note?: string
}

/** The vowel signs of Arabic and Hebrew, which are usually left out in writing. */
const UNWRITTEN = /[\u0591-\u05c7\u0640\u064b-\u065f\u0670]/g
const ACCENTS = /[\u0300-\u036f]/g

/** Letters and numbers in small letters. Punctuation and capitals are nobody's mistake here. */
export const tidy = (text: string) =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(UNWRITTEN, "")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim()

/** Without accents too. The vowel signs of Hindi or Thai are letters, and stay. */
const bare = (text: string) =>
  tidy(text).normalize("NFD").replace(ACCENTS, "").normalize("NFC")

/** Without the spaces, which not every way of writing has. */
export const tight = (text: string) => tidy(text).replace(/ /g, "")

/** One letter is wrong, missing or too many. */
function offByOne(a: string, b: string): boolean {
  const [short, long] = [[...a], [...b]].sort((x, y) => x.length - y.length)
  if (long.length - short.length > 1 || long.length < 4) return false
  let at = 0
  while (at < short.length && short[at] === long[at]) at++
  const rest = short.slice(long.length === short.length ? at + 1 : at)
  return rest.join("") === long.slice(at + 1).join("")
}

/** English that says the same another way, and how it is said here. */
const ENGLISH = new Map([
  ..."zero one two three four five six seven eight nine ten"
    .split(" ")
    .map((word, number): [string, string] => [String(number), word]),
  ["100", "hundred"],
  ["1000", "thousand"],
  ["10000", "ten thousand"],
  ["am", "be"],
  ["is", "be"],
  ["are", "be"],
  ["hi", "hello"],
  ["okay", "ok"],
  ["mister", "mr"],
  ["mom", "mum"],
  ["gray", "grey"],
  ["program", "programme"],
])

/** What a meaning comes down to: "to be ill" is "ill", "eyes" are an "eye", "colour" is "color", and "2" is "two". */
function gist(english: string): string[] {
  const plain = tidy(english.replace(/['’]/g, ""))
    .split(" ")
    .map((word) => ENGLISH.get(word) ?? word)
    .join(" ")
  const core = plain
    .replace(/\b(to|a|an|the)\b/g, "")
    .trim()
    .replace(/^be +(?=.)/, "")
    .replace(/(?<=.) +at$/, "")
    .replace(/^bye$/, "goodbye")
    .replace(/(?<=[a-z]{3})our\b/g, "or")
    .replace(/(?<=[a-z]{2})tre\b/g, "ter")
    // Most languages have words for one and for many, but Chinese doesn't, and the news isn't new.
    .replace(/\b(?!news\b)([a-z]{2,}[^s\W])s\b/g, "$1")
  return (core || plain).split(/ +/)
}

/** The same English, where a slip in a long word is no matter. In a short one it is another word: "where" and "there". */
const sameGist = (one: string[], other: string[]) =>
  one.join("") === other.join("") ||
  (one.length === other.length &&
    one.every(
      (word, at) =>
        word === other[at] || (word.length > 6 && offByOne(word, other[at]))
    ))

/** Whether it is what a word means, in English. One meaning is enough: 好 is "good", and it is "well". */
function means(typed: string, { meanings }: Word): boolean {
  const given = [typed, ...typed.split(/[;,/]|\b(?:and|or)\b/i)]
    .filter(tidy)
    .map(gist)
  const wanted = meanings
    .flatMap((meaning) => [meaning, ...glosses(meaning)])
    .map(gist)
  return given.some((one) => wanted.some((other) => sameGist(one, other)))
}

function checkChinese(typed: string, word: Word): Verdict {
  const { text, other, reading } = word
  if (hasHan(typed))
    return {
      right: [text, other].some((form) => form && tight(form) === tight(typed)),
    }
  const sound = typedPinyin(typed)
  const wanted = [
    typedPinyin(reading),
    typedPinyin(soundsOf(asSpoken(piecesOf(text, reading))).join(" ")),
  ]
  if ((sound && wanted.includes(sound)) || means(typed, word))
    return { right: true }
  if (!sound || toneless(sound) !== toneless(wanted[0])) return { right: false }
  return sound === toneless(sound)
    ? { right: true, note: `With its tones it is ${joined(reading)}.` }
    : {
        right: false,
        note: `Those are the right sounds, but the tones are ${joined(reading)}.`,
      }
}

function checkWord(typed: string, word: Word, chinese: boolean): Verdict {
  if (chinese) return checkChinese(typed, word)
  const given = tidy(typed)
  const wanted = tidy(word.text)
  if (!given) return { right: false }
  if (given === wanted) return { right: true }
  if (bare(given) === bare(wanted))
    return { right: true, note: `Mind the accents: it is ${word.text}.` }
  if (word.reading && bare(given) === bare(word.reading))
    return { right: true, note: `It is written ${word.text}.` }
  const kana = word.reading || word.text
  if (KANA.test(kana)) {
    const same = sameSound(typed, kana)
    if (same)
      return {
        right: true,
        note:
          same === "short"
            ? `Mind the long vowels: it is ${romaji(kana)}, written ${word.text}.`
            : `It is written ${word.text}.`,
      }
  }
  if (means(typed, word)) return { right: true }
  return offByOne(given, wanted)
    ? { right: false, note: "Almost: one letter is off." }
    : { right: false }
}

/** What was typed after hearing a word: the word, how it sounds, or what it means. */
export function checkTyped(
  typed: string,
  word: Word,
  chinese: boolean,
  /** Words that sound just the same. Nobody can hear which of them it is. */
  twins: Word[] = []
): Verdict {
  const verdict = checkWord(typed, word, chinese)
  if (verdict.right) return verdict
  const twin = twins.find((one) => checkWord(typed, one, chinese).right)
  return twin
    ? {
        right: true,
        note: `${twin.text} sounds the same. This time it was ${word.text}.`,
      }
    : verdict
}

/** Which of `wanted` were heard, in their order: the longest run through both. */
export function heardOf(wanted: string[], heard: string[]): boolean[] {
  const table = Array.from({ length: wanted.length + 1 }, () =>
    new Array<number>(heard.length + 1).fill(0)
  )
  for (let i = wanted.length - 1; i >= 0; i--)
    for (let j = heard.length - 1; j >= 0; j--)
      table[i][j] =
        wanted[i] === heard[j]
          ? table[i + 1][j + 1] + 1
          : Math.max(table[i + 1][j], table[i][j + 1])
  const found = wanted.map(() => false)
  for (let i = 0, j = 0; i < wanted.length && j < heard.length; ) {
    if (wanted[i] === heard[j]) {
      found[i++] = true
      j++
    } else if (table[i + 1][j] >= table[i][j + 1]) i++
    else j++
  }
  return found
}

export type SpokenVerdict = Verdict & {
  /** The words or syllables that should have been said, and whether they were heard. */
  parts: { text: string; heard: boolean }[]
}

/** A sentence is understood with a word or two missing. A single word is not. */
const enough = (found: boolean[]) =>
  found.length > 0 &&
  found.filter(Boolean).length >=
    (found.length > 3 ? Math.ceil(found.length * 0.7) : found.length)

/** Something said aloud in Chinese, by its sound: he, she and it are the same to the ear. */
export function checkSpokenChinese(
  wanted: Piece[],
  heard: Piece[]
): SpokenVerdict {
  const said = wanted.filter(([, reading]) => reading)
  const found = heardOf(
    said.map(([, reading]) => toneless(reading!).toLowerCase()),
    soundsOf(heard).map((sound) => toneless(sound).toLowerCase())
  )
  const right = enough(found)
  const sounds = (pieces: Piece[]) => soundsOf(pieces).join(" ").toLowerCase()
  const [mine, theirs] = [sounds(said), sounds(heard)]
  return {
    right,
    parts: said.map(([text], index) => ({ text, heard: found[index] })),
    // For a single word, another tone is usually another word. Browsers like to hear more than one syllable: 你好 for 你.
    ...(right && said.length <= 3 && !` ${theirs} `.includes(` ${mine} `)
      ? {
          note: `I heard ${joined(theirs)}, and this is ${joined(mine)}. Listen to the tones once more.`,
        }
      : {}),
  }
}

/** Something said aloud in any other language, word by word, or sign by sign where there are no spaces. */
export function checkSpoken(wanted: string, heard: string): SpokenVerdict {
  const words = tidy(wanted).split(" ").filter(Boolean)
  const spaced = words.length > 1 || !NO_SPACES.test(wanted)
  const units = (text: string) =>
    spaced ? bare(text).split(" ").filter(Boolean) : [...tight(text)]
  const found = heardOf(units(wanted), units(heard))
  return {
    right: enough(found),
    parts: (spaced ? words : [...tight(wanted)]).map((text, index) => ({
      text,
      heard: found[index] ?? false,
    })),
  }
}

/** Writing that puts no spaces between words. */
export const NO_SPACES =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u
