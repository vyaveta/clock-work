import type { FileKind, Section } from "./lib/document"

/** A file someone talks to Pika about. Its text is in their own database; this is what the app remembers of it. */
export type LearningFile = {
  id: string
  name: string
  kind: FileKind
  pages: number
  /** The page numbers were worked out from the length of the text. */
  guessed: boolean
  /** Pages without any text on them. */
  empty: number
  /** Of the file, in bytes. */
  size: number
  characters: number
  /** How many passages it was cut into. */
  passages: number
  /** How many of those can be found by what they mean, and not only by their words. */
  embedded: number
  /** What worked that out. Numbers from different ones can't be compared. Null: nothing did. */
  embedder: string | null
  /** "adding" until all of its text has arrived. */
  status: "adding" | "ready"
  credentialId: string
  /** Where its text is, without the password. */
  database: string
  sections: Section[]
  addedAt: string
}

/** A list doesn't need the headings of every file. */
export type FileSummary = Omit<LearningFile, "sections">

/** One conversation about all files together. */
export const ALL_FILES = "all"

/** A passage an answer was made from. */
export type Source = {
  /** The number it has in the answer: [2]. */
  n: number
  file: string
  name: string
  page: number
  guessed: boolean
  heading: string
  position: number
  /** What it says. Null when the file is gone. */
  text: string | null
}

export type Message = {
  id: number
  who: "you" | "pika"
  text: string
  /** The AI that answered. */
  by?: string
  sources?: Source[]
}

/** What the server sends while it answers, a line of JSON each. */
export type AnswerLine =
  | {
      kind: "start"
      /** The AI that answers. */
      by: string
      /** It has all of the text, a selection from all over it, or what fits the question best. */
      from: "all" | "spread" | "search"
      /** The passages it has, still without their text. */
      sources: Source[]
    }
  | { kind: "text"; text: string }
  /** Another service takes over, or none is left. What was said so far doesn't count. */
  | { kind: "switched"; note: string }
  /** No AI can answer: none is connected, or all are resting. The best passages, best first, have to do. */
  | { kind: "found"; why: "none" | "resting"; sources: Source[] }
  /** `saved`: the question and the answer are kept. `sources`: the passages the answer names, with their text. */
  | { kind: "done"; saved: boolean; text: string; sources: Source[] }
  | { kind: "failed"; message: string }

/** How far working out what a file's passages are about has come. */
export type EmbedProgress = {
  embedded: number
  passages: number
  /** Seconds until the service takes more. */
  wait?: number
  /** Why it stopped, when waiting won't help. */
  problem?: string
  /** None of the person's keys can do this. */
  needsKey?: boolean
}

/** Things that can be asked with a button, and need no guessing what was meant. */
export type Aim = "explain" | "points" | "quiz"

/** What the browser tells the server about a file it has read. */
export const FILE_NAME = 200
export const QUESTION = 2000
/** Passages sent to the server at once, and how many characters they may have together. */
export const BATCH = { passages: 200, characters: 400_000 }
export const PASSAGE = 4000
