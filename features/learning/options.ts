import type { Depth, Level } from "./types"

/** The choices on the "New plan" form, shared with the server's checks. */

export const LEVELS: Record<Level, { label: string; hint: string }> = {
  beginner: { label: "Beginner", hint: "New to it" },
  intermediate: { label: "Intermediate", hint: "Know the basics" },
  advanced: { label: "Advanced", hint: "Going for mastery" },
}

export const DEPTHS: Record<
  Depth,
  { label: string; hint: string; topics: number; modules: string }
> = {
  overview: {
    label: "Overview",
    hint: "About 15 topics",
    topics: 15,
    modules: "4 to 5",
  },
  standard: {
    label: "Standard",
    hint: "About 30 topics",
    topics: 30,
    modules: "6 to 8",
  },
  deep: {
    label: "Deep",
    hint: "About 50 topics",
    topics: 50,
    modules: "8 to 10",
  },
}

export const SUBJECT_IDEAS = [
  "Rust for backend development",
  "System design interviews",
  "Machine learning from scratch",
  "Conversational Spanish",
  "Personal finance basics",
  "Guitar fingerstyle",
]

/** A one-on-one with Pika. */
export const VIVA = {
  questions: 5,
  /** Answers needed before it can be ended early and marked. */
  minimum: 2,
  answer: 2000,
  /** Reports kept for each topic. */
  kept: 30,
  /** The most that is taken of one conversation. */
  lines: 160,
  line: 4000,
}

export const PLAN_LIMITS = {
  subject: 200,
  goal: 500,
  known: 1000,
  notes: 10_000,
  explanation: 4000,
  question: 2000,
  /** Plans one person can keep. */
  plans: 30,
  minHours: 0.5,
  maxHours: 80,
  /** The longest single time log. */
  logMinutes: 480,
}
