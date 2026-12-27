/**
 * The learning campaign's shapes, shared by the browser and the server. Days are "2026-12-22" (the person's own
 * calendar day, as their browser sees it); moments are ISO strings. See documentation/LEARNING_CAMPAIGN.md.
 */

export type TopicStatus = "todo" | "learning" | "done"
export type Level = "beginner" | "intermediate" | "advanced"
export type Depth = "overview" | "standard" | "deep"

export type ProviderId =
  | "gemini"
  | "groq"
  | "openrouter"
  | "nvidia"
  | "cloudflare"
  | "openai"
  | "anthropic"

/** Which AI writes for a plan: the service, the model and one of the person's saved keys (null: the app's own). */
export type AiSettings = {
  provider: ProviderId
  model: string
  credentialId: string | null
}

/** Spaced repetition: how far a finished topic has got, and when it should be looked at again. */
export type Review = { stage: number; due: string; last: string | null }

/** Quiz results of a topic. `best` is a percentage. */
export type QuizScore = { best: number; attempts: number; at: string }

/** What Notion and the app last agreed on, so a sync can tell which side changed since. */
export type NotionBase = {
  status: TopicStatus
  notes: string
  studied: number
  review: string | null
  due: string | null
}

export type NotionLink = {
  pageId: string
  base: NotionBase
  /** The topic's lesson has been written into its Notion page. */
  lessonSent: boolean
}

export type Topic = {
  id: string
  moduleId: string
  title: string
  summary: string
  /** How long it should take to learn, practice included. */
  minutes: number
  /** 1 easy, 2 medium, 3 hard. */
  difficulty: number
  /** Topics to learn first (ids). Only ever earlier ones, so there are no circles. */
  prerequisites: string[]
  status: TopicStatus
  /** Minutes actually studied, from the focus timer and logged time. */
  studied: number
  notes: string
  quiz: QuizScore | null
  review: Review | null
  completedAt: string | null
  /** When the status or the notes last changed. */
  updatedAt: string
  hasLesson: boolean
  notion: NotionLink | null
}

export type Module = {
  id: string
  title: string
  summary: string
  /** A small thing to make or do that shows the module was learned. */
  project: string
}

export type Targets = {
  weeklyHours: number
  /** The day everything should be learned by, or null for no date. */
  date: string | null
}

export type NotionConnection = {
  credentialId: string
  databaseId: string
  dataSourceId: string
  url: string
  /** How the Status column was made: Notion's status type, or a plain select where that was refused. */
  statusType: "status" | "select"
  /** Send each change to Notion as it is made. */
  autoSync: boolean
  lastSyncedAt: string | null
}

export type LearningPlan = {
  id: string
  /** What the person typed. */
  subject: string
  title: string
  summary: string
  goal: string
  /** What they said they already know. */
  known: string
  level: Level
  depth: Depth
  modules: Module[]
  topics: Topic[]
  targets: Targets
  /** When each module should be finished (by module id), set from the targets and kept until they change. */
  schedule: Record<string, string>
  /** The day the plan was made, for working out the pace. */
  startedOn: string
  ai: AiSettings
  notion: NotionConnection | null
  createdAt: string
  updatedAt: string
  /** Goes up with every saved change, so two changes at once can't overwrite each other. */
  version: number
}

/** One card on the Learning page. */
export type PlanSummary = {
  id: string
  title: string
  subject: string
  level: Level
  total: number
  done: number
  /** How much of the estimated time is behind, 0 to 100. */
  percent: number
  nextTopic: string | null
  dueReviews: number
  targetDate: string | null
  hasNotion: boolean
  updatedAt: string
}

/** What was studied on one day. `byPlan` holds the minutes of each plan. */
export type ActivityDay = {
  date: string
  minutes: number
  completed: number
  reviews: number
  byPlan: Record<string, number>
}

export type SearchKind = "video" | "article" | "docs"

export type Lesson = {
  /** Markdown. */
  overview: string
  keyPoints: string[]
  /** Markdown; code goes in fenced blocks. */
  example: string
  practice: string[]
  pitfalls: string[]
  /** Searches to run, not links: an AI makes up addresses. */
  searches: { label: string; query: string; kind: SearchKind }[]
  model: string
  createdAt: string
}

export type QuizQuestion = {
  question: string
  options: string[]
  answer: number
  explanation: string
}

export type Quiz = { questions: QuizQuestion[]; createdAt: string }

/** The AI's verdict on the person explaining a topic in their own words. */
export type ExplainReview = {
  score: number
  strengths: string[]
  gaps: string[]
  followUp: string
}

/** One question of a one-on-one with Pika and what was answered. An empty answer is "I don't know". */
/** Something that was said in a one-on-one. */
export type VivaLine = { who: "you" | "pika"; text: string }
export type VivaTurn = { question: string; answer: string }

/** What Pika asks next, and what it says first about the answer before. No marks are given until the end. */
export type VivaQuestion = { reaction: string; question: string }

/** The result of a one-on-one, kept with the topic's notes. Marks are out of 10. */
export type VivaReport = {
  id: string
  score: number
  summary: string
  answers: (VivaTurn & { score: number; feedback: string; better: string })[]
  strengths: string[]
  /** What they got wrong, each with what is right. Reports from before this was kept have none. */
  mistakes?: string[]
  improvements: string[]
  nextSteps: string[]
  model: string
  createdAt: string
}

export type ChatTurn = { role: "you" | "tutor"; text: string }

/** A YouTube video saved to a topic, and how far it has been watched. Times are in seconds. */
export type TopicVideo = {
  topicId: string
  videoId: string
  title: string
  channel: string
  /** 0 until the player has said. */
  duration: number
  /** Where to carry on from. */
  position: number
  /** The stretches that have been played, in order and apart from each other. */
  watched: [number, number][]
  /** How long was spent watching, which counts as study time. */
  seconds: number
  completed: boolean
  /** Goes up when the video is started over, so a player opened before that cannot undo it. */
  round: number
  addedAt: string
  watchedAt: string | null
}

/** What the player reports every few seconds: where it is, and what was played since the last report. */
export type WatchReport = {
  planId: string
  topicId: string
  videoId: string
  round: number
  position: number
  duration: number
  ranges: [number, number][]
  /** Time spent watching that should count as study time (none while the focus timer is counting it). */
  seconds: number
  today: string
}
