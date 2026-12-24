import "server-only"
import { addDays } from "@/features/learning/lib/dates"
import { LearningError } from "@/features/learning/server/errors"
import { addActivity } from "@/features/learning/server/store"
import {
  answered,
  freshLeft,
  soonAgain,
  type Standing,
  standingOf,
} from "../lib/cards"
import { isMandarin, languageOf, levelsOf } from "../lib/catalog"
import { tilesOf } from "../lib/exercises"
import { soundsOf } from "../lib/pinyin"
import { heardAs } from "../lib/word-list"
import type {
  Answer,
  Card,
  Course,
  CourseSummary,
  Extras,
  Piece,
  PracticeSet,
  StudyCard,
  StudySet,
  Word,
} from "../types"
import { readChinese } from "./chinese"
import { allGraded, firstWords, gradedList, listsFor } from "./graded"
import { tileSounds } from "./recordings"
import * as store from "./store"
import { extrasFor, nextWords, search } from "./words"

/** Learning languages: what the pages ask for and change. "Today" is always the person's own day. */

/** Words to look at again in one go. After that a break does good. */
const AT_ONCE = 40
/** Days of new words that are counted, for the chart. */
const HISTORY = 30

const DICTIONARY_AWAY =
  "The dictionary isn't answering right now, so there are fewer new words. Try again in a few minutes."

export const languageNamed = (id: string) => {
  const language = languageOf(id)
  if (!language) throw new LearningError("We don't have that language.", 404)
  return language
}

/** Study time is kept with that of the learning plans, so it counts for the same streak. */
const activityOf = (language: string) => `language:${language}`

const NONE: store.Counts = { learned: 0, due: {}, fresh: {} }

export async function coursesOf(
  userId: string,
  today: string
): Promise<CourseSummary[]> {
  const [courses, counts] = await Promise.all([
    store.listCourses(userId),
    store.countCards(userId, addDays(today, -HISTORY)),
  ])
  return (
    courses
      .flatMap((course) => {
        const name = languageOf(course.language)?.name
        const { at, ...rest } = course
        void at
        return name
          ? [{ ...rest, name, ...(counts.get(course.language) ?? NONE) }]
          : []
      })
      // The one they are furthest with leads. The others stay in the order they were begun.
      .sort((one, other) => other.learned - one.learned)
  )
}

export async function addLanguage(
  userId: string,
  {
    language: id,
    level,
    perDay,
    today,
  }: { language: string; level: string; perDay: number; today: string }
) {
  const language = languageNamed(id)
  const levels = levelsOf(language)
  await store.insertCourse(userId, {
    language: id,
    level: levels.some((one) => one.id === level) ? level : levels[0].id,
    perDay,
    autoplay: true,
    slow: false,
    readings: true,
    startedOn: today,
  })
}

export type Settings = Partial<
  Pick<Course, "level" | "perDay" | "autoplay" | "slow" | "readings">
>

export async function changeSettings(
  userId: string,
  id: string,
  settings: Settings
) {
  const language = languageNamed(id)
  const { level } = settings
  if (level && !levelsOf(language).some((one) => one.id === level))
    throw new LearningError("That level isn't there.")
  const before = await store.findCourse(userId, id)
  const moved = level !== undefined && level !== before.level
  await store.changeCourse(userId, id, {
    ...settings,
    // Another level starts at its own first word.
    ...(moved ? { at: 0 } : {}),
  })
  // The words that wait come from the old level. Those someone chose stay.
  if (moved) await store.dropWaiting(userId, id)
}

export const removeLanguage = store.deleteCourse

const withExtras = (cards: Card[], extras: Record<string, Extras>) =>
  cards.map((card): StudyCard => ({ ...card, ...extras[card.word.text] }))

/** The words of a session: those that are due, and the new ones of the day. `more`: new ones beyond the daily number. */
export async function study(
  userId: string,
  { language, today, more }: { language: string; today: string; more: number }
): Promise<StudySet> {
  const course = await store.findCourse(userId, language)
  const [{ cards: due, count }, counts] = await Promise.all([
    store.dueCards(userId, language, today, AT_ONCE),
    store.countCards(userId, today),
  ])
  const { fresh: learned } = counts.get(language) ?? NONE
  const wanted =
    more || freshLeft({ perDay: course.perDay, fresh: learned }, today)
  let fresh = await store.newCards(userId, language, wanted)
  let trouble: string | undefined

  if (fresh.length < wanted) {
    const known = await store.cardTexts(userId, language)
    const next = await nextWords(course, wanted - fresh.length, known)
    await store.insertCards(
      userId,
      language,
      next.words.map((word, index) => ({ word, position: course.at + index }))
    )
    if (next.at > course.at) await store.moveOn(userId, course, next.at)
    if (next.words.length)
      fresh = await store.newCards(userId, language, wanted)
    if (next.trouble) trouble = DICTIONARY_AWAY
    else if (next.ended && !fresh.length)
      trouble =
        "You have been through every word we have for this language. You can still add your own."
  }

  const extras = await extrasFor(
    course,
    [...due, ...fresh].map(({ word }) => word)
  )
  return {
    due: withExtras(due, extras),
    fresh: withExtras(fresh, extras),
    more: count - due.length,
    ...(trouble ? { trouble } : {}),
  }
}

/** Looks up the words of tomorrow and their examples while nobody waits for them. */
export async function prepare(userId: string, language: string) {
  const [course, known] = await Promise.all([
    store.findCourse(userId, language),
    store.cardTexts(userId, language),
  ])
  const { words } = await nextWords(course, course.perDay, known)
  await Promise.all([
    extrasFor(course, words.slice(0, EXAMPLES_AT_ONCE), { sentences: true }),
    extrasFor(course, words, { recordings: true }),
  ])
}

/** Each word's examples are a question of their own, while recordings are looked up many at a time. */
const EXAMPLES_AT_ONCE = 10

/** Examples and recordings for some of someone's words, or `only` one of the two. */
export async function extras(
  userId: string,
  {
    language,
    words,
    only,
  }: {
    language: string
    words: string[]
    only?: "sentences" | "recordings"
  }
) {
  const wanted =
    only === "recordings" ? words : words.slice(0, EXAMPLES_AT_ONCE)
  const [course, cards] = await Promise.all([
    store.findCourse(userId, language),
    store.findCards(userId, language, wanted),
  ])
  return extrasFor(
    course,
    cards.map(({ word }) => word),
    { sentences: only !== "recordings", recordings: only !== "sentences" }
  )
}

export async function grade(
  userId: string,
  {
    language,
    text,
    answer,
    today,
    minutes,
  }: {
    language: string
    text: string
    answer: Answer
    today: string
    minutes: number
  }
): Promise<Card> {
  const { before, after } = await store.changeCard(
    userId,
    language,
    text,
    (card) => answered(card, answer, today)
  )
  const counts = after !== before && answer !== "already"
  if (minutes || counts)
    await addActivity(userId, today, activityOf(language), {
      minutes,
      reviews: counts ? 1 : 0,
    })
  return after
}

export const addTime = (
  userId: string,
  {
    language,
    today,
    minutes,
  }: { language: string; today: string; minutes: number }
) => addActivity(userId, today, activityOf(language), { minutes })

/** Enough words for a round of questions. */
const FOR_PRACTICE = 16

export async function practice(
  userId: string,
  { language: id }: { language: string }
): Promise<PracticeSet> {
  const language = languageNamed(id)
  const course = await store.findCourse(userId, id)
  const learned = await store.someLearned(userId, id, FOR_PRACTICE)
  const [known, first, graded, all] = await Promise.all([
    extrasFor(
      course,
      learned.map(({ word }) => word)
    ),
    firstWords(language),
    listsFor(language) ? gradedList(language, 0) : [],
    allGraded(language),
  ])
  const cards = withExtras(learned, known)
  const heard = new Set(learned.map(({ word }) => heardAs(word)))
  return {
    cards,
    others: [...first, ...graded].filter(({ meanings }) => meanings.length),
    twins: [...first, ...all].filter((word) => heard.has(heardAs(word))),
    sounds: await tileSounds(
      language,
      cards.flatMap(({ sentences = [] }) =>
        sentences.flatMap((sentence) => tilesOf(sentence, language.speech))
      )
    ),
  }
}

export async function practised(
  userId: string,
  {
    language,
    today,
    minutes,
    missed,
  }: { language: string; today: string; minutes: number; missed: string[] }
) {
  await store.findCourse(userId, language)
  await Promise.all(
    missed.map((text) =>
      store
        .changeCard(userId, language, text, (card) => soonAgain(card, today))
        // It was removed in between.
        .catch(() => null)
    )
  )
  if (minutes) await addTime(userId, { language, today, minutes })
}

export type FoundWord = { word: Word; standing: Standing | null }

export async function findWords(
  userId: string,
  {
    language: id,
    query,
    written,
  }: { language: string; query: string; written?: boolean }
): Promise<{ words: FoundWord[]; trouble: boolean }> {
  const { words, trouble } = await search(languageNamed(id), query, written)
  const mine = new Map(
    (
      await store.findCards(
        userId,
        id,
        words.map(({ text }) => text)
      )
    ).map((card) => [card.word.text, standingOf(card)])
  )
  return {
    words: words.map((word) => ({
      word,
      standing: mine.get(word.text) ?? null,
    })),
    trouble,
  }
}

/** Adds a word someone chose. It comes first among the new ones. */
export async function addWord(
  userId: string,
  {
    language: id,
    text,
    meaning,
  }: { language: string; text: string; meaning: string }
): Promise<Word> {
  const language = languageNamed(id)
  await store.findCourse(userId, id)
  const found = (await search(language, text, true)).words.find(
    (word) => word.text === text || word.other === text
  )
  if (!found && !meaning)
    throw new LearningError(
      "We couldn't find that word. Write what it means to add it anyway."
    )
  const word: Word = found
    ? { ...found, ...(meaning ? { meanings: [meaning] } : {}) }
    : {
        text,
        reading: isMandarin(language)
          ? soundsOf(await readChinese(text)).join(" ")
          : "",
        kinds: [],
        meanings: [meaning],
      }
  await store.insertCards(userId, id, [
    // The last one that was added comes first.
    { word, position: -Date.now(), own: true },
  ])
  // It was waiting further down the list.
  await store.putFirst(userId, id, word.text)
  return word
}

export const removeWord = store.deleteCard

export const wordsOf = store.searchCards

/** Chinese that was heard or written, with its pinyin. */
export const readText = async ({
  language,
  text,
}: {
  language: string
  text: string
}): Promise<Piece[]> =>
  isMandarin(languageNamed(language)) ? readChinese(text) : [[text]]
