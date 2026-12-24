import "server-only"
import { scriptOf, type Language } from "../lib/catalog"
import { UNLISTED } from "../lib/names"
import { syllablesOf } from "../lib/pinyin"
import { readLine, traditional } from "../lib/word-list"
import type { Word } from "../types"

/** The word lists that come with the app. They are only read when somebody learns the language. */

type Load = () => Promise<{ default: string[] }>

const LISTS: Record<string, Load[]> = {
  hsk: [
    () => import("../data/hsk-1.json"),
    () => import("../data/hsk-2.json"),
    () => import("../data/hsk-3.json"),
    () => import("../data/hsk-4.json"),
    () => import("../data/hsk-5.json"),
    () => import("../data/hsk-6.json"),
    () => import("../data/hsk-7.json"),
  ],
  jlpt: [
    () => import("../data/jlpt-n5.json"),
    () => import("../data/jlpt-n4.json"),
    () => import("../data/jlpt-n3.json"),
    () => import("../data/jlpt-n2.json"),
    () => import("../data/jlpt-n1.json"),
  ],
}

const read = new Map<string, Promise<Word[]>>()

function once(key: string, load: () => Promise<Word[]>) {
  const known = read.get(key)
  if (known) return known
  const words = load()
  read.set(key, words)
  return words
}

/** How many lists there are for a language that has graded ones. */
export const listsFor = ({ order }: Language) => LISTS[order]?.length ?? 0

/** The words of one level, in the order to learn them. */
export function gradedList(language: Language, index: number): Promise<Word[]> {
  const { order } = language
  const list = once(`${order}:${index}`, async () =>
    (await LISTS[order][index]()).default.map(readLine)
  )
  if (scriptOf(language) !== "Hant") return list
  return once(`${order}:${index}:Hant`, async () => {
    const [words, { toMeasure }] = await Promise.all([list, characters()])
    return words.map((word) => traditional(word, toMeasure))
  })
}

/** Every graded word of a language. */
export const allGraded = async (language: Language) =>
  (
    await Promise.all(
      Array.from({ length: listsFor(language) }, (_, index) =>
        gradedList(language, index)
      )
    )
  ).flat()

type Script = "Hans" | "Hant"
type Characters = {
  toTraditional: (simplified: string) => string
  toSimplified: (traditional: string) => string
  /** For a character that counts things, from simplified to traditional. */
  toMeasure: (simplified: string) => string
  /** A text in the other way of writing, word by word: 面 is 麵 in 面包店, and stays 面 in 见面. */
  convert: (text: string, script: Script) => string
  /** A text that should be in one way of writing already. Only characters that don't exist in it are changed. */
  mend: (text: string, script: Script) => string
}

/** 只 is another character when it counts cats, and 出 when it counts plays. 台 doesn't have to change. */
const MEASURES: Record<string, string> = { 只: "隻", 出: "齣", 台: "台" }

let known: Promise<Characters> | undefined

/** How often a character is written in each way. */
type Tally = Map<string, Map<string, number>>

const count = (tally: Tally, character: string, form: string) => {
  const forms = tally.get(character) ?? new Map<string, number>()
  tally.set(character, forms.set(form, (forms.get(form) ?? 0) + 1))
}

/** The way most words have it: 面 is 面 in 见面, and 麵 only in noodles. Of two as common, the one learned first. */
const usual = (tally: Tally) =>
  new Map(
    Array.from(tally, ([character, forms]) => [
      character,
      [...forms].reduce((best, form) => (form[1] > best[1] ? form : best))[0],
    ])
  )

/** Characters some people write for others: 著 is 着 in 看著, but not in 著名. */
export const withoutVariants = (text: string) =>
  text
    .replaceAll("裏", "里")
    .replaceAll("妳", "你")
    .replaceAll("牠", "它")
    .replace(/(?<![显顯名土原编編论論专專巨])著(?![名作称稱者书書述])/g, "着")
    .replace(/甚(?=[么麼])/g, "什")

/** Characters in the other way of writing Chinese, learned from the words that are written in both. */
export function characters(): Promise<Characters> {
  known ??= Promise.all(
    LISTS.hsk.map(async (load) => (await load()).default)
  ).then((lists) => {
    const inTraditional: Tally = new Map()
    const inSimplified: Tally = new Map()
    const words = {
      Hant: new Map<string, string>(),
      Hans: new Map<string, string>(),
    }
    for (const line of lists.flat()) {
      const forms = line.split("|", 2)
      const [text, other] = forms.map((form) => [...form])
      if (text.length !== other.length) continue
      if (!words.Hant.has(forms[0])) words.Hant.set(forms[0], forms[1])
      if (!words.Hans.has(forms[1])) words.Hans.set(forms[1], forms[0])
      text.forEach((character, at) => {
        count(inTraditional, character, other[at])
        count(inSimplified, other[at], character)
      })
    }
    const traditionals = usual(inTraditional)
    const simplified = usual(inSimplified)
    return {
      toTraditional: (character) => traditionals.get(character) ?? character,
      toSimplified: (character) => simplified.get(character) ?? character,
      toMeasure: (character) =>
        MEASURES[character] ?? traditionals.get(character) ?? character,
      convert(text, script) {
        const letters = [...text]
        const single = script === "Hant" ? traditionals : simplified
        let written = ""
        for (let at = 0, length; at < letters.length; at += length) {
          const upTo = (count: number) => letters.slice(at, at + count).join("")
          length = Math.min(4, letters.length - at)
          while (length > 1 && !words[script].has(upTo(length))) length--
          const part = upTo(length)
          written +=
            (length > 1 ? words[script].get(part) : single.get(part)) ?? part
        }
        return written
      },
      mend(text, script) {
        const [own, other] =
          script === "Hans"
            ? [traditionals, simplified]
            : [simplified, traditionals]
        const usualText =
          script === "Hans"
            ? withoutVariants(text)
            : text.replaceAll("裏", "裡")
        return Array.from(usualText, (character) =>
          own.has(character) ? character : (other.get(character) ?? character)
        ).join("")
      },
    }
  })
  return known
}

type Listed = {
  /** Those that are in no list count as the second. */
  level: number
  /** A syllable for each character. */
  sounds: string[]
  listed: boolean
}

let lookup: Promise<Map<string, Listed>> | undefined

/** The Mandarin words by how they are written in simplified characters. */
export function lexicon() {
  lookup ??= Promise.all(
    LISTS.hsk.map(async (load, index) =>
      (await load()).default.map(readLine).flatMap(({ text, reading }) => {
        const level = index + 1
        const sounds = syllablesOf(reading)
        const word = { text, entry: { level, sounds, listed: true } }
        // The lists have 面条儿, as Beijing says it. Most people write 面条.
        return sounds.length > 2 && sounds.at(-1) === "r"
          ? [
              word,
              {
                text: text.slice(0, -1),
                entry: { level, sounds: sounds.slice(0, -1), listed: true },
              },
            ]
          : [word]
      })
    )
  ).then(
    (lists) =>
      new Map([
        ...UNLISTED.map(
          ([text, sounds]) =>
            [text, { level: 2, sounds, listed: false }] as const
        ),
        ...lists
          .flat()
          .filter(({ text, entry }) => [...text].length === entry.sounds.length)
          // The first level a word is in counts.
          .reverse()
          .map(({ text, entry }) => [text, entry] as const),
      ])
  )
  return lookup
}

let signs: Promise<Map<string, number>> | undefined

/** The first level with a character in one of its words: 没 is in no list, but 没有 is among the first words. */
export function signLevels() {
  signs ??= lexicon().then((words) => {
    const levels = new Map<string, number>()
    for (const [word, { level, listed }] of words)
      for (const sign of listed ? word : "")
        if (level < (levels.get(sign) ?? Infinity)) levels.set(sign, level)
    return levels
  })
  return signs
}

let first: Promise<Record<string, string[]>> | undefined

/** "Hello", "water" and "to eat": what to start any language with. */
export function firstWords({ id }: Language): Promise<Word[]> {
  return once(`first:${id}`, async () => {
    first ??= import("../data/first-words.json").then(
      (data) => data.default as Record<string, string[]>
    )
    return ((await first)[id] ?? []).map(readLine)
  })
}
