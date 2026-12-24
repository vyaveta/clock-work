/**
 * Learning a language: the shapes shared by the browser and the server. Days are "2026-12-23", the person's own. See
 * documentation/LANGUAGES.md.
 */
import type { Review } from "@/features/learning/types"

/** A bit of text with how it is read, to be written above it: ["学", "xué"]. Without a reading: ["！"]. */
export type Piece = [text: string, reading?: string]

export type Gender = "masculine" | "feminine" | "neuter" | "common"

export type Word = {
  /** As it is written, and what it is known by within its language. */
  text: string
  /** How it is said: pinyin with a space between the syllables, letters we can read, or phonetic signs. */
  reading: string
  /**
   * The same word written another way: in the other kind of Chinese characters, or with the stress and the vowels that
   * only learners get to see in Russian and Arabic.
   */
  other?: string
  /** "noun", "verb" … */
  kinds: string[]
  meanings: string[]
  gender?: Gender
  /** What Chinese counts it with, and how that is read: "本 běn" for books. */
  measures?: string[]
  /** Its entry in Wiktionary, for a word that came from there. */
  source?: string
}

/** An example from Tatoeba. */
export type Sentence = {
  id: number
  text: string
  /** With the readings, for Chinese and Japanese. */
  pieces?: Piece[]
  /** Its words, and what is between them, where something here finds those better than the browser would: in Chinese. */
  words?: string[]
  translation: string
  /** Who wrote it at Tatoeba, for the credit. Empty when it was written for the app. */
  by: string
}

/** Somebody saying a word. */
export type Recording = {
  /** One sound, or one for each syllable of a word that nobody was recorded saying whole. */
  urls: string[]
  by: string
  license: string
  licenseUrl: string
  page: string
}

/** What is looked up for a word after it was given to someone. What isn't known yet is left out. */
export type Extras = {
  sentences?: Sentence[]
  /** Null when nobody was recorded saying it. */
  recording?: Recording | null
}

/** A word someone learns. */
export type Card = {
  word: Word
  /** Null until it is known. */
  review: Review | null
  /** Null as well for a word that was known before it came up here. */
  learnedOn: string | null
  /** How often it was forgotten. */
  lapses: number
  /** They added it themselves. */
  own: boolean
}

export type StudyCard = Card & Extras

/** A language someone learns, and how they want to. */
export type Course = {
  language: string
  level: string
  /** New words a day. */
  perDay: number
  /** Says each word as it comes up. */
  autoplay: boolean
  /** Speaks slowly. */
  slow: boolean
  /** Shows how a word is read before the answer, too. */
  readings: boolean
  startedOn: string
}

export type CourseSummary = Course & {
  /** What the language is called. */
  name: string
  /** Words learned so far. */
  learned: number
  /** How many to look at again, by the day they are due. */
  due: Record<string, number>
  /** How many were new, by day, over the last days. */
  fresh: Record<string, number>
}

/** What to study now. */
export type StudySet = {
  due: StudyCard[]
  fresh: StudyCard[]
  /** More are due than fit in one go. */
  more: number
  /** Why there are fewer new words than there should be. */
  trouble?: string
}

/** What to practise with. */
export type PracticeSet = {
  /** Words that were learned. */
  cards: StudyCard[]
  /** Others to choose wrong answers from. */
  others: Word[]
  /** Every word that sounds the same as one of the cards. By ear, nobody can tell them apart. */
  twins: Word[]
  /** Somebody saying each word of the examples, by `soundKey`. The page itself says who they are. */
  sounds: Record<string, string[]>
}

/** How well a word was known. "already": it was known before it came up here. */
export type Answer = "knew" | "missed" | "already"

/** Something in the language that is learned, and how it is read. */
export type Phrase = {
  text: string
  pieces: Piece[]
  /** As in a `Sentence`. */
  words?: string[]
  /** How it is read, where that can't be written above it. */
  reading: string
}

/** One turn of a conversation with Pika. */
export type TalkTurn = { who: "you" | "pika"; text: string }

/** What Pika says in a conversation, with help to understand it and to answer. */
export type TalkReply = {
  say: Phrase & { translation: string }
  /** What the learner said last. Null when Pika speaks first. */
  heard: Phrase | null
  /** Pika got to say whether that was right. */
  judged: boolean
  /** The same said better. Null when nothing was wrong with it. */
  correction: (Phrase & { why: string }) | null
  /** Things the learner could say next. */
  ideas: (Phrase & { translation: string })[]
  /** Which goals of the scene they have reached by now, by their place. */
  reached: number[]
  /** Another AI than usual answered, and why. */
  note: string
}
