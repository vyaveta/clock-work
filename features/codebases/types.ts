import type { Facts } from "./lib/facts"
import type { Graph } from "./lib/graph"
import type { Overview } from "./lib/overview"

/** Whom something is explained to. */
export const LEVELS = ["beginner", "developer", "interview"] as const
export type Level = (typeof LEVELS)[number]

export type Stats = {
  files: number
  lines: number
  /** The most used one first. */
  languages: string[]
  about: string
}

/** A codebase in the list. */
export type Listed = {
  id: string
  name: string
  /** Null: its files were never all added. */
  stats: Stats | null
  updatedAt: string
}

/** Something an AI wrote about a codebase, kept so that it is only paid for once. */
export type Note = {
  /** What it is about (lib/targets.ts). */
  target: string
  level: Level
  /** What it was made from. When that changed, the note may be wrong. */
  madeOf: string
  by: string
  body:
    | { kind: "text"; text: string }
    | { kind: "overview"; overview: Overview }
}

/** What the server sends while something is explained, a line of JSON each. */
export type ExplainLine =
  | { kind: "start"; by: string }
  | { kind: "text"; text: string }
  /** Another service takes over. What was said so far doesn't count. */
  | { kind: "switched"; note: string }
  | { kind: "done"; note: Note; saved: boolean }
  | { kind: "failed"; message: string }

/** The longest question that can be asked. */
export const QUESTION = 2000

export type TalkMessage = {
  id: number
  who: "you" | "pika"
  content: string
  /** The AI that answered. */
  by: string | null
}

export type Codebase = {
  id: string
  name: string
  /** Null: its files were never all added. */
  graph: Graph | null
  notes: Note[]
  talk: TalkMessage[]
}

/** A file as it goes to the server. A very long one goes in pieces. */
export type SentFile = {
  path: string
  text: string
  /** Which piece it is, from 0, and whether it is the last one. */
  piece?: { at: number; last: boolean }
}

/** Some lines of a file, with what is known about all of it. */
export type Code = {
  path: string
  text: string
  /** The number of the first line. */
  from: number
  /** How many lines the whole file has. */
  lines: number
  facts: Facts
}
