import "server-only"
import type { Filter } from "mongodb"
import { LearningError } from "@/features/learning/server/errors"
import { getMongoDatabase } from "@/lib/mongodb"
import type { Standing } from "../lib/cards"
import { KNOWN_STAGE } from "../lib/cards"
import { patternsFor } from "../lib/find"
import type { Card, Course, Recording, Sentence, Word } from "../types"
import type { Found } from "./dictionary"

/**
 * Where languages are kept, in MongoDB beside the learning plans: a document for each language someone learns, and one
 * for each of their words. Every read and write of those names the owner. What was looked up about a word is kept once,
 * for everybody who learns it.
 */

type CourseDoc = Course & {
  _id: string
  userId: string
  /** How far the list of words was gone through. */
  at: number
}
/** `rev` goes up with every save, so two windows at once can't undo each other's answers. */
type CardDoc = Card & {
  _id: string
  userId: string
  language: string
  /** Its place among the new words. */
  position: number
  addedAt: string
  rev: number
}
export type WordDoc = {
  _id: string
  /** What the dictionary says. Null: it doesn't have the word. */
  found?: Found | null
  foundAt?: string
  sentences?: Sentence[]
  sentencesAt?: string
  recording?: Recording | null
  recordingAt?: string
}
type ListDoc = { _id: string; words: string[]; madeAt: string }

let indexes: Promise<unknown> | undefined

async function collections() {
  const database = await getMongoDatabase()
  const courses = database.collection<CourseDoc>("learning_languages")
  const cards = database.collection<CardDoc>("learning_language_cards")
  const words = database.collection<WordDoc>("learning_language_words")
  const lists = database.collection<ListDoc>("learning_language_lists")
  indexes ??= Promise.all([
    courses.createIndex({ userId: 1 }),
    cards.createIndex({ userId: 1, language: 1, "review.due": 1 }),
    cards.createIndex({ userId: 1, language: 1, position: 1 }),
  ]).catch((error) => {
    indexes = undefined
    console.error(
      "Could not index the language collections",
      error instanceof Error ? error.name : "Error"
    )
  })
  await indexes
  return { courses, cards, words, lists }
}

export type StoredCourse = Course & { at: number }

const toCourse = (doc: CourseDoc): StoredCourse => ({
  language: doc.language,
  level: doc.level,
  perDay: doc.perDay,
  autoplay: doc.autoplay,
  slow: doc.slow,
  readings: doc.readings,
  startedOn: doc.startedOn,
  at: doc.at,
})

/** A stored word without what only the server needs. */
const toCard = (doc: CardDoc): Card => ({
  word: doc.word,
  review: doc.review,
  learnedOn: doc.learnedOn,
  lapses: doc.lapses,
  own: doc.own,
})

const notLearned = () =>
  new LearningError("You aren't learning that language. Add it first.", 404)
const notYours = () =>
  new LearningError("That word isn't among yours any more.", 404)

const courseId = (userId: string, language: string) => `${userId}:${language}`

export async function listCourses(userId: string) {
  const { courses } = await collections()
  const found = await courses
    .find({ userId })
    .sort({ startedOn: 1, _id: 1 })
    .limit(200)
    .toArray()
  return found.map(toCourse)
}

export async function findCourse(userId: string, language: string) {
  const { courses } = await collections()
  const found = await courses.findOne({
    _id: courseId(userId, language),
    userId,
  })
  if (!found) throw notLearned()
  return toCourse(found)
}

/** Adds a language. One that is there already stays as it is. */
export async function insertCourse(userId: string, course: Course) {
  const { courses } = await collections()
  await courses.updateOne(
    { _id: courseId(userId, course.language) },
    { $setOnInsert: { ...course, userId, at: 0 } },
    { upsert: true }
  )
}

export async function changeCourse(
  userId: string,
  language: string,
  fields: Partial<Omit<StoredCourse, "language">>
) {
  const { courses } = await collections()
  const changed = await courses.findOneAndUpdate(
    { _id: courseId(userId, language), userId },
    { $set: fields },
    { returnDocument: "after" }
  )
  if (!changed) throw notLearned()
  return toCourse(changed)
}

/** Remembers how far the list was gone through, unless the level was changed in between. */
export async function moveOn(
  userId: string,
  { language, level }: Course,
  at: number
) {
  const { courses } = await collections()
  await courses.updateOne(
    { _id: courseId(userId, language), userId, level },
    { $max: { at } }
  )
}

export async function deleteCourse(userId: string, language: string) {
  const { courses, cards } = await collections()
  const { deletedCount } = await courses.deleteOne({
    _id: courseId(userId, language),
    userId,
  })
  if (!deletedCount) throw notLearned()
  await cards.deleteMany({ userId, language })
}

export type Counts = {
  learned: number
  due: Record<string, number>
  fresh: Record<string, number>
}

/** How many words are known, when they are due, and how many were new on each day from `since` on, by language. */
export async function countCards(userId: string, since: string) {
  const { cards } = await collections()
  const [due, fresh] = await Promise.all([
    cards
      .aggregate<{ _id: { language: string; day: string }; count: number }>([
        { $match: { userId, review: { $ne: null } } },
        {
          $group: {
            _id: { language: "$language", day: "$review.due" },
            count: { $sum: 1 },
          },
        },
      ])
      .toArray(),
    cards
      .aggregate<{ _id: { language: string; day: string }; count: number }>([
        { $match: { userId, learnedOn: { $gte: since } } },
        {
          $group: {
            _id: { language: "$language", day: "$learnedOn" },
            count: { $sum: 1 },
          },
        },
      ])
      .toArray(),
  ])
  const counts = new Map<string, Counts>()
  const of = (language: string) => {
    const known = counts.get(language) ?? { learned: 0, due: {}, fresh: {} }
    counts.set(language, known)
    return known
  }
  for (const { _id, count } of due) {
    of(_id.language).due[_id.day] = count
    of(_id.language).learned += count
  }
  for (const { _id, count } of fresh) of(_id.language).fresh[_id.day] = count
  return counts
}

const cardId = (userId: string, language: string, text: string) =>
  `${userId}:${language}:${text}`

/** Words to look at again, those that waited the longest first. */
export async function dueCards(
  userId: string,
  language: string,
  today: string,
  limit: number
) {
  const { cards } = await collections()
  const due = { userId, language, "review.due": { $lte: today } }
  const [found, count] = await Promise.all([
    cards.find(due).sort({ "review.due": 1, _id: 1 }).limit(limit).toArray(),
    cards.countDocuments(due),
  ])
  return { cards: found.map(toCard), count }
}

/** Words that wait to be learned: those someone added themselves, then the others in their order. */
export async function newCards(
  userId: string,
  language: string,
  limit: number
) {
  if (limit < 1) return []
  const { cards } = await collections()
  const found = await cards
    .find({ userId, language, review: null })
    .sort({ own: -1, position: 1 })
    .limit(limit)
    .toArray()
  return found.map(toCard)
}

/** Some of the words that were learned, by chance. Those that are new or were forgotten lately are the likeliest. */
export async function someLearned(
  userId: string,
  language: string,
  limit: number
) {
  const { cards } = await collections()
  const some = (which: Record<string, unknown>) =>
    cards
      .aggregate<CardDoc>([
        { $match: { userId, language, ...which } },
        { $sample: { size: limit } },
      ])
      .toArray()
  const [shaky, any] = await Promise.all([
    some({ "review.stage": { $lte: 1 } }),
    some({ review: { $ne: null } }),
  ])
  const seen = new Set<string>()
  return [...shaky, ...any]
    .filter(({ _id }) => !seen.has(_id) && seen.add(_id))
    .map(toCard)
}

/** How many words someone learned in a language. */
export async function countLearned(userId: string, language: string) {
  const { cards } = await collections()
  return cards.countDocuments({ userId, language, review: { $ne: null } })
}

/** Every word someone has in a language, as it is written. */
export async function cardTexts(userId: string, language: string) {
  const { cards } = await collections()
  const found = await cards
    .find({ userId, language })
    .project<{ word: { text: string } }>({ _id: 0, "word.text": 1 })
    .toArray()
  return new Set(found.map(({ word }) => word.text))
}

/** Adds words. Those that are there already keep their progress. */
export async function insertCards(
  userId: string,
  language: string,
  found: { word: Word; position: number; own?: boolean }[]
) {
  if (!found.length) return
  const { cards } = await collections()
  const addedAt = new Date().toISOString()
  await cards.bulkWrite(
    found.map(({ word, position, own = false }) => ({
      updateOne: {
        filter: { _id: cardId(userId, language, word.text) },
        update: {
          $setOnInsert: {
            userId,
            language,
            word,
            position,
            own,
            addedAt,
            review: null,
            learnedOn: null,
            lapses: 0,
            rev: 0,
          },
        },
        upsert: true,
      },
    })),
    { ordered: false }
  )
}

export async function findCards(
  userId: string,
  language: string,
  texts: string[]
) {
  const { cards } = await collections()
  const found = await cards
    .find({
      _id: { $in: texts.map((text) => cardId(userId, language, text)) },
      userId,
    })
    .toArray()
  return found.map(toCard)
}

/** Changes a word, worked out again if it was saved in between. Leaving it as it is saves nothing. */
export async function changeCard(
  userId: string,
  language: string,
  text: string,
  change: (card: Card) => Card
) {
  const { cards } = await collections()
  const _id = cardId(userId, language, text)
  for (let attempt = 0; attempt < 6; attempt++) {
    const found = await cards.findOne({ _id, userId })
    if (!found) throw notYours()
    const before = toCard(found)
    const after = change(before)
    if (after === before) return { before, after }
    const { matchedCount } = await cards.updateOne(
      { _id, userId, rev: found.rev },
      { $set: after, $inc: { rev: 1 } }
    )
    if (matchedCount) return { before, after }
  }
  throw new LearningError(
    "The word was being changed somewhere else. Try again.",
    409
  )
}

export async function deleteCard(
  userId: string,
  language: string,
  text: string
) {
  const { cards } = await collections()
  await cards.deleteOne({ _id: cardId(userId, language, text), userId })
}

/** Forgets the words that wait to be learned, but for those someone added themselves. */
export async function dropWaiting(userId: string, language: string) {
  const { cards } = await collections()
  await cards.deleteMany({ userId, language, review: null, own: false })
}

/** Puts a waiting word before all others. */
export async function putFirst(userId: string, language: string, text: string) {
  const { cards } = await collections()
  await cards.updateOne(
    { _id: cardId(userId, language, text), userId, review: null },
    { $set: { own: true, position: -Date.now() } }
  )
}

const STANDINGS: Record<Standing, Filter<CardDoc>> = {
  new: { review: null },
  learning: { "review.stage": { $lt: KNOWN_STAGE } },
  known: { "review.stage": { $gte: KNOWN_STAGE } },
}

/** Someone's words, a page at a time, those learned last first. */
export async function searchCards(
  userId: string,
  language: string,
  {
    query,
    standing,
    skip,
    limit,
  }: { query: string; standing: Standing | null; skip: number; limit: number }
) {
  const { cards } = await collections()
  const { text, reading } = patternsFor(query)
  const like = ($regex: string) => ({ $regex, $options: "i" })
  const filter: Filter<CardDoc> = {
    userId,
    language,
    ...(standing ? STANDINGS[standing] : {}),
    ...(text
      ? {
          $or: [
            { "word.text": like(text) },
            { "word.other": like(text) },
            { "word.meanings": like(text) },
            ...(reading ? [{ "word.reading": like(reading) }] : []),
          ],
        }
      : {}),
  }
  const [found, count] = await Promise.all([
    cards
      .find(filter)
      .sort({ learnedOn: -1, own: -1, position: 1 })
      .skip(skip)
      .limit(limit)
      .toArray(),
    cards.countDocuments(filter),
  ])
  return { cards: found.map(toCard), count }
}

const wordId = (language: string, text: string) => `${language}:${text}`

/** What is known already about some words, by the word. */
export async function findWords(language: string, texts: string[]) {
  const { words } = await collections()
  const found = await words
    .find({ _id: { $in: texts.map((text) => wordId(language, text)) } })
    .toArray()
  return new Map(
    found.map((doc) => [doc._id.slice(language.length + 1), doc] as const)
  )
}

export async function saveWord(
  language: string,
  text: string,
  fields: Omit<WordDoc, "_id">
) {
  const { words } = await collections()
  await words.updateOne(
    { _id: wordId(language, text) },
    { $set: fields },
    { upsert: true }
  )
}

export async function findList(language: string) {
  const { lists } = await collections()
  return (await lists.findOne({ _id: language }))?.words ?? null
}

export async function saveList(language: string, words: string[]) {
  const { lists } = await collections()
  await lists.updateOne(
    { _id: language },
    { $set: { words, madeAt: new Date().toISOString() } },
    { upsert: true }
  )
}
