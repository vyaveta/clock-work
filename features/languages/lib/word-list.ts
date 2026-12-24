/** The word lists that come with the app: a line for each word, with its parts between bars. */
import type { Gender, Word } from "../types"
import { unmarked } from "./entry"
import { KANA, sameSound } from "./kana"
import { toneless, typedPinyin } from "./pinyin"

const GENDERS: Record<string, Gender> = {
  masculine: "masculine",
  feminine: "feminine",
  neuter: "neuter",
  common: "common",
}

/** "书|書|shū|noun|book|本 běn". The last part is what Chinese counts it with, or its gender. */
export function readLine(line: string): Word {
  const [text, other, reading, kinds, meanings, last = ""] = line.split("|")
  const gender = GENDERS[last]
  return {
    text,
    reading,
    ...(other && other !== text ? { other } : {}),
    kinds: kinds ? kinds.split(",") : [],
    meanings: meanings ? meanings.split(" / ") : [],
    ...(gender ? { gender } : last ? { measures: last.split(",") } : {}),
  }
}

/** A word as it is written in Taiwan, from how it is written in China. */
export function traditional(
  word: Word,
  /** The same for a single character. */
  character: (simplified: string) => string
): Word {
  const { text, other, measures, ...rest } = word
  return {
    ...rest,
    text: other ?? text,
    ...(other ? { other: text } : {}),
    ...(measures
      ? { measures: measures.map((one) => [...one].map(character).join("")) }
      : {}),
  }
}

const CYRILLIC: [string, string][] = [
  ["dž", "џ"],
  ["lj", "љ"],
  ["nj", "њ"],
  ...Array.from(
    "abcčćdđefghijklmnoprsštuvzž",
    (letter, at): [string, string] => [
      letter,
      "абцчћдђефгхијклмнопрсштувзж"[at],
    ]
  ),
]

/** Serbian is written in two alphabets. The list of its words has the other one. */
export const cyrillic = (text: string) =>
  CYRILLIC.reduce(
    (written, [from, to]) => written.replaceAll(from, to),
    text.toLowerCase()
  )

/** What a meaning comes down to: "to eat (a meal)" is "eat". */
export const glosses = (meaning: string) =>
  meaning
    .toLowerCase()
    .replace(/\s*\([^)]*\)/g, "")
    .split(/[,;/]\s*/)
    .map((part) => part.replace(/^(to|a|an|the) /, "").trim())

/** What there is to hear of a word: 他, 她 and 它 are all "tā". */
export const heardAs = ({ text, reading }: Pick<Word, "text" | "reading">) =>
  (reading || text).toLowerCase()

/** Small words that are written onto the next one: the l' of l'addition, and "and" and "the" in Arabic and Hebrew. */
const ATTACHED = [
  /^\p{L}{1,5}['’](?=\p{L}{2})/u,
  /^[وف](?=\p{L}{2})/u,
  /^[بلك]?ال(?=\p{L}{2})/u,
  /^[ובלמהש](?=\p{L}{2})/u,
]

/** What to look for when a dictionary doesn't have a word as it was written: with less and less added to it. */
export function barer(text: string): string[] {
  const found = [unmarked(text)]
  for (const small of ATTACHED) found.push(found.at(-1)!.replace(small, ""))
  return [...new Set(found)].filter((one) => one !== text)
}

/** Words that fit what was typed: how it is written, how it sounds or what it means. The closest first. */
export function searchWords(words: Word[], query: string, limit = 20): Word[] {
  const wanted = query.trim().toLowerCase()
  if (!wanted) return []
  const sound = typedPinyin(wanted)
  const plain = toneless(sound)
  const meaning = glosses(wanted)[0]
  const starts = new RegExp(
    `\\b${meaning.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`,
    "i"
  )

  const score = (word: Word) => {
    const forms = [word.text, word.other ?? ""].map((form) =>
      form.toLowerCase()
    )
    if (forms.includes(wanted)) return 0
    const reading = typedPinyin(word.reading)
    if (reading && (reading === sound || toneless(reading) === plain))
      // With the wrong tones it is another word, but maybe the one that was meant.
      return reading === sound || sound === plain ? 1 : 3
    if (meaning && word.meanings.some((one) => glosses(one).includes(meaning)))
      return 1
    const kana = word.reading || word.text
    if (KANA.test(kana) && sameSound(wanted, kana)) return 1
    if (forms.some((form) => form.startsWith(wanted))) return 2
    if (plain.length > 1 && reading && toneless(reading).startsWith(plain))
      return 4
    if (meaning.length > 2 && word.meanings.some((one) => starts.test(one)))
      return 4
    return forms.some((form) => form.includes(wanted)) ? 5 : null
  }

  return words
    .flatMap((word) => {
      const found = score(word)
      return found === null ? [] : [{ word, found }]
    })
    .sort((a, b) => a.found - b.found)
    .slice(0, limit)
    .map(({ word }) => word)
}
