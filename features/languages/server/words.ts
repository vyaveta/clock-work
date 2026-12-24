import "server-only"
import {
  isMandarin,
  type Language,
  languageOf,
  levelOf,
  scriptOf,
} from "../lib/catalog"
import { hasHan, soundsOf } from "../lib/pinyin"
import { judgeByList, judgeBySigns, type Judge } from "../lib/sentences"
import { barer, cyrillic, searchWords } from "../lib/word-list"
import type { Course, Extras, Word } from "../types"
import { judgeFor, readChinese } from "./chinese"
import { type Found, fromEnglish, lookUp } from "./dictionary"
import { examplesAhead } from "./examples"
import {
  allGraded,
  characters,
  firstWords,
  gradedList,
  listsFor,
} from "./graded"
import { findRecordings } from "./recordings"
import {
  findList,
  findWords,
  saveList,
  saveWord,
  type StoredCourse,
} from "./store"
import { commonWords, findSentences } from "./tatoeba"
import { askText, SourceError } from "./web"

/**
 * Which words come next in a language, and everything that is looked up about them. An answer of the free sources is
 * kept in the database, so a word is only looked up once, whoever learns it.
 */

const DAY = 86_400_000

/** What was found stays for half a year. What wasn't may have been added since, so that is asked again sooner. */
const isRecent = (at: string | undefined, found: boolean) =>
  at !== undefined && Date.now() - Date.parse(at) < (found ? 180 : 14) * DAY

const now = () => new Date().toISOString()

/** A word in the dictionary, from the database if it was looked up before. */
async function lookedUp(
  language: Language,
  text: string
): Promise<Found | null> {
  const known = (await findWords(language.id, [text])).get(text)
  if (isRecent(known?.foundAt, Boolean(known?.found)))
    return known!.found ?? null
  const found = isMandarin(language)
    ? await lookUpChinese(language, text)
    : await lookUp(language, text)
  await saveWord(language.id, text, { found, foundAt: now() })
  return found
}

/** A Chinese word that isn't in the lists. The dictionary has it in traditional characters. */
async function lookUpChinese(
  language: Language,
  text: string
): Promise<Found | null> {
  const { convert, toMeasure } = await characters()
  const traditional = convert(text, "Hant")
  const found =
    (await lookUp(language, traditional)) ??
    (traditional === text ? null : await lookUp(language, text))
  if (!found) return null
  const other = traditional === text ? convert(text, "Hans") : traditional
  const { source, kinds, meanings, measures = [] } = found.word
  const counted = await Promise.all(
    measures.map(async (one) => {
      const [[, sound = ""]] = await readChinese(one)
      const written = language.speech === "zh-TW" ? toMeasure(one) : one
      return `${written} ${sound}`.trim()
    })
  )
  return {
    plain: true,
    word: {
      text,
      ...(other === text ? {} : { other }),
      reading: soundsOf(await readChinese(text)).join(" "),
      kinds,
      meanings,
      ...(counted.length ? { measures: counted } : {}),
      ...(source ? { source } : {}),
    },
  }
}

const LISTS =
  "https://cdn.jsdelivr.net/gh/hermitdave/FrequencyWords@525f9b560de45753a5ea01069454e72e9aa541c6/content/2018"
/** As many words as anybody gets to from here. */
const LONGEST = 8000

/** Words worth looking up: no numbers, and no signs. */
const isWord = (text: string) => /^[\p{L}\p{M}'’-]+$/u.test(text)

async function makeList(language: Language) {
  if (!language.order) return commonWords(language)
  const [code, whole] = language.order.split("_full")
  const text = await askText(
    `${LISTS}/${code}/${code}_${whole === undefined ? "50k" : "full"}.txt`,
    30
  )
  const words = (text ?? "")
    .split("\n", LONGEST * 1.5)
    .map((line) => line.slice(0, line.indexOf(" ")).trim())
    .filter(isWord)
    .slice(0, LONGEST)
  return language.id === "sr" ? words.map(cyrillic) : words
}

const lists = new Map<string, Promise<string[]>>()

/** The words of a language by how common they are. Made once: read from a list, or counted from its sentences. */
export function listOf(language: Language): Promise<string[]> {
  const known = lists.get(language.id)
  if (known) return known
  const list = (async () => {
    const stored = await findList(language.id)
    if (stored) return stored
    const made = await makeList(language)
    if (made.length) await saveList(language.id, made)
    return made
  })()
  lists.set(language.id, list)
  // It is tried again next time.
  list.then(
    (words) => words.length || lists.delete(language.id),
    () => lists.delete(language.id)
  )
  return list
}

/** Who tells which sentences are easy in a language. Nobody, when there is nothing to go by. */
async function judgeOf(
  language: Language,
  skip: number
): Promise<Judge | undefined> {
  if (isMandarin(language)) return judgeFor(skip + 1)
  const levels = listsFor(language)
  if (levels) {
    const lists = await Promise.all(
      Array.from({ length: levels }, (_, index) => gradedList(language, index))
    )
    return judgeBySigns(
      lists.map((words) => words.map(({ text }) => text)),
      skip,
      language.speech
    )
  }
  const list = await listOf(language).catch(() => [])
  return list.length ? judgeByList(list, language.speech) : undefined
}

/** Everything there is to learn from a level on, in its order. Lists are only read when they are reached. */
async function* sourcesOf(
  language: Language,
  skip: number
): AsyncGenerator<(Word | string)[]> {
  if (!skip) yield await firstWords(language)
  const levels = listsFor(language)
  if (levels)
    for (let index = skip; index < levels; index++)
      yield await gradedList(language, index)
  else yield (await listOf(language)).slice(skip)
}

async function candidates(
  language: Language,
  skip: number,
  at: number,
  count: number
) {
  const found: (Word | string)[] = []
  let from = at
  for await (const list of sourcesOf(language, skip)) {
    found.push(...list.slice(from, from + count - found.length))
    from = Math.max(0, from - list.length)
    if (found.length >= count) break
  }
  return found
}

/** A candidate with everything that belongs on its card. Null when it isn't worth learning by itself. */
async function resolved(
  language: Language,
  candidate: Word | string
): Promise<Word | null> {
  if (typeof candidate === "string") {
    const found = await lookedUp(language, candidate)
    return found?.plain ? found.word : null
  }
  if (listsFor(language)) return candidate
  if (!candidate.meanings.length)
    return (await lookedUp(language, candidate.text))?.word ?? null
  // The meaning is known. How it sounds is nice to have.
  const found = await lookedUp(language, candidate.text).catch(() => null)
  if (found?.word.text !== candidate.text) return candidate
  const { reading, other, gender, source } = found.word
  return {
    ...candidate,
    reading: candidate.reading || reading,
    ...(candidate.other || other ? { other: candidate.other ?? other } : {}),
    ...(gender && candidate.kinds[0] === "noun"
      ? { gender: candidate.gender ?? gender }
      : {}),
    ...(source ? { source } : {}),
  }
}

/** How long the next words may be looked for, in milliseconds. */
const PATIENCE = 25_000

/** The next words of a course that aren't in `known` yet, and how far the list is gone through then. */
export async function nextWords(
  course: Pick<StoredCourse, "language" | "level" | "at">,
  count: number,
  known: Set<string>
): Promise<{ words: Word[]; at: number; ended: boolean; trouble: boolean }> {
  const language = languageOf(course.language)!
  const { skip } = levelOf(language, course.level)
  const taken = new Set(known)
  const words: Word[] = []
  const until = Date.now() + PATIENCE
  let { at } = course
  while (words.length < count && Date.now() < until) {
    let found: (Word | null)[]
    try {
      const batch = await candidates(
        language,
        skip,
        at,
        Math.max(8, count - words.length)
      )
      if (!batch.length) return { words, at, ended: true, trouble: false }
      found = await Promise.all(
        batch.map((candidate) =>
          typeof candidate !== "string" && taken.has(candidate.text)
            ? null
            : resolved(language, candidate)
        )
      )
    } catch (error) {
      if (!(error instanceof SourceError)) throw error
      return { words, at, ended: false, trouble: true }
    }
    for (const word of found) {
      if (words.length === count) break
      at++
      if (!word || taken.has(word.text)) continue
      taken.add(word.text)
      words.push(word)
    }
  }
  return { words, at, ended: false, trouble: false }
}

/** Adds the pinyin and the words on the way out. That takes no time, and what is kept can't fall behind how it is done. */
async function withPinyin(extras: Record<string, Extras>) {
  const { words } = await judgeFor(1)
  await Promise.all(
    Object.values(extras).map(async (one) => {
      if (one.sentences)
        one.sentences = await Promise.all(
          one.sentences.map(async (sentence) => ({
            ...sentence,
            pieces: await readChinese(sentence.text),
            words: words(sentence.text),
          }))
        )
    })
  )
  return extras
}

/** Examples and a recording for some words, looked up where that wasn't done before. */
export async function extrasFor(
  course: Pick<Course, "language" | "level">,
  words: Word[],
  /** What may be looked up. The rest is only given when it is known already. */
  wanted: { sentences?: boolean; recordings?: boolean } = {}
): Promise<Record<string, Extras>> {
  const language = languageOf(course.language)!
  const [known, ahead, chosen] = await Promise.all([
    findWords(
      language.id,
      words.map(({ text }) => text)
    ),
    // These were worked out before, so there is nothing to look up, and nothing to keep.
    isMandarin(language) ? findRecordings(language, words) : null,
    isMandarin(language) ? examplesAhead(language, words) : null,
  ])
  const extras: Record<string, Extras> = {}
  const lacking = { sentences: [] as Word[], recording: [] as Word[] }
  for (const word of words) {
    const doc = known.get(word.text)
    const examples = chosen?.get(word.text) ?? doc?.sentences
    const sentences =
      Boolean(chosen?.has(word.text)) ||
      isRecent(doc?.sentencesAt, Boolean(doc?.sentences?.length))
    const recording =
      ahead !== null || isRecent(doc?.recordingAt, Boolean(doc?.recording))
    if (!sentences && wanted.sentences) lacking.sentences.push(word)
    if (!recording && wanted.recordings) lacking.recording.push(word)
    // Old ones are better than none, but asking for more is what gets new ones.
    extras[word.text] = {
      ...(examples && (sentences || wanted.sentences)
        ? { sentences: examples }
        : {}),
      ...(ahead
        ? { recording: ahead.get(word.text) }
        : doc?.recording !== undefined && (recording || wanted.recordings)
          ? { recording: doc.recording }
          : {}),
    }
  }

  const put = (text: string, found: Extras) => {
    extras[text] = { ...extras[text], ...found }
  }
  const attempt = async (job: () => Promise<void>) => {
    try {
      await job()
    } catch (error) {
      if (!(error instanceof SourceError)) throw error
    }
  }
  const judge = lacking.sentences.length
    ? await judgeOf(language, levelOf(language, course.level).skip)
    : undefined
  await Promise.all([
    ...lacking.sentences.map((word) =>
      attempt(async () => {
        const sentences = await findSentences(language, word, judge)
        put(word.text, { sentences })
        await saveWord(language.id, word.text, {
          sentences,
          sentencesAt: now(),
        })
      })
    ),
    attempt(async () => {
      if (!lacking.recording.length) return
      const found = await findRecordings(language, lacking.recording)
      await Promise.all(
        Array.from(found, ([text, recording]) => {
          put(text, { recording })
          return saveWord(language.id, text, {
            recording,
            recordingAt: now(),
          })
        })
      )
    }),
  ])
  return isMandarin(language) ? withPinyin(extras) : extras
}

const seen = () => {
  const texts = new Set<string>()
  return (word: Word) => !texts.has(word.text) && Boolean(texts.add(word.text))
}

/** Words that fit what was typed, in the language or in English. `trouble`: the dictionary couldn't be asked. */
export async function search(
  language: Language,
  query: string,
  /** It is known to be in the language. Spanish has a "once" of its own, which has nothing to do with the English one. */
  written = false
): Promise<{ words: Word[]; trouble: boolean }> {
  const words = [
    ...(await firstWords(language)),
    ...(await allGraded(language)),
  ].filter(seen())
  const similar = searchWords(words, query)
  // In a text, a word may only have its capital because it is the first.
  const small = query.toLowerCase()
  const isIt = (text: string | undefined) =>
    text === query || (written && text?.toLowerCase() === small)
  // What was typed itself comes before the words it is a part of.
  const exact = similar.filter(({ text, other }) => isIt(text) || isIt(other))
  const known = !written
    ? similar
    : exact.length || query.length < 2
      ? []
      : similar.filter(({ text }) => text.startsWith(query)).slice(0, 3)
  let trouble = false
  const look = async (...texts: string[]) => {
    try {
      for (const text of texts) {
        const found = await lookedUp(language, text)
        if (found) return found.word
      }
    } catch (error) {
      if (!(error instanceof SourceError)) throw error
      trouble = true
    }
  }

  // Chinese can only be looked up as it is written there.
  const typed =
    !exact.length && (!isMandarin(language) || hasHan(query))
      ? await look(
          // German has "Ich", the ego, too. USA stays as it is.
          written && /^\p{Lu}\P{Lu}*$/u.test(query) ? small : query,
          ...barer(query)
        )
      : undefined
  const translated: (typeof typed)[] = []
  if (!written && known.length < 3 && /^[a-z' -]+$/i.test(query)) {
    const written = await inScriptOf(language)
    const translations = (
      await fromEnglish(language, query).catch(() => [])
    ).flatMap((text) => written(text) ?? [])
    translated.push(
      ...(await Promise.all(
        [...new Set(translations)].slice(0, 4).map((text) => look(text))
      ))
    )
  }
  const found = [...exact, typed, ...known, ...translated].filter(
    (word) => word !== undefined
  )
  // No dictionary has a phrase, but the lists have its words.
  if (!found.length && isMandarin(language) && hasHan(query)) {
    const parts = (await judgeFor(1)).words(query)
    found.push(
      ...parts.flatMap(
        (part) =>
          words.find(({ text, other }) => text === part || other === part) ?? []
      )
    )
  }
  return { words: found.filter(seen()), trouble }
}

/** A translation as the language is written here. Null for one that only comes in the other alphabet. */
async function inScriptOf(language: Language) {
  const { id, dictionary } = language
  const script = scriptOf(language)
  if (script) {
    const { convert } = await characters()
    return (text: string) => convert(text, script)
  }
  // Serbian, Croatian and Bosnian share a dictionary, which has every word in both alphabets.
  return (text: string) =>
    dictionary === "sh" && /\p{Script=Cyrillic}/u.test(text) !== (id === "sr")
      ? null
      : text
}
