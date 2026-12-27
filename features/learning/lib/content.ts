import type {
  ExplainReview,
  Lesson,
  Quiz,
  SearchKind,
  VivaReport,
} from "../types"
import { clampInt, clean } from "./roadmap"

/** Holding the AI's lessons, quizzes and verdicts to size and shape before they are saved or shown. Pure. */

const block = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max) : ""

const list = (value: unknown, max: number, items = 8) =>
  (Array.isArray(value) ? value : [])
    .map((item) => clean(item, max))
    .filter(Boolean)
    .slice(0, items)

const KINDS: SearchKind[] = ["video", "article", "docs"]

export function toLesson(
  raw: {
    overview: string
    keyPoints: string[]
    example: string
    practice: string[]
    pitfalls: string[]
    searches: { label: string; query: string; kind: string }[]
  },
  model: string,
  now: string
): Lesson | null {
  const overview = block(raw.overview, 8000)
  if (!overview) return null
  return {
    overview,
    keyPoints: list(raw.keyPoints, 400),
    example: block(raw.example, 6000),
    practice: list(raw.practice, 500, 6),
    pitfalls: list(raw.pitfalls, 400, 6),
    searches: (Array.isArray(raw.searches) ? raw.searches : [])
      .map((search) => ({
        label: clean(search?.label, 100),
        query: clean(search?.query, 200),
        kind: KINDS.includes(search?.kind as SearchKind)
          ? (search.kind as SearchKind)
          : "article",
      }))
      .filter((search) => search.query)
      .map((search) => ({ ...search, label: search.label || search.query }))
      .slice(0, 5),
    model,
    createdAt: now,
  }
}

/** Questions that can't be answered (no options, or no right one among them) are dropped. */
export function toQuiz(
  raw: {
    questions: {
      question: string
      options: string[]
      answer: number
      explanation: string
    }[]
  },
  now: string
): Quiz | null {
  const questions = (Array.isArray(raw.questions) ? raw.questions : [])
    .map((item) => ({
      question: block(item?.question, 600),
      options: (Array.isArray(item?.options) ? item.options : [])
        .map((option) => clean(option, 300))
        .slice(0, 6),
      answer: Math.round(Number(item?.answer)),
      explanation: block(item?.explanation, 800),
    }))
    .filter(
      (item) =>
        item.question &&
        item.options.length >= 2 &&
        item.options.every(Boolean) &&
        item.answer >= 0 &&
        item.answer < item.options.length
    )
    .slice(0, 10)
  return questions.length ? { questions, createdAt: now } : null
}

/**
 * Models put the right answer first far more often than chance, which would give it away. Each question's options
 * are put in a new order.
 */
export function shuffleOptions(
  quiz: Quiz,
  random: () => number = Math.random
): Quiz {
  return {
    ...quiz,
    questions: quiz.questions.map((item) => {
      const order = item.options.map((_, index) => index)
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1))
        ;[order[i], order[j]] = [order[j], order[i]]
      }
      return {
        ...item,
        options: order.map((index) => item.options[index]),
        answer: order.indexOf(item.answer),
      }
    }),
  }
}

export function toExplainReview(raw: {
  score: number
  strengths: string[]
  gaps: string[]
  followUp: string
}): ExplainReview {
  const score = Number(raw.score)
  return {
    score: score <= 0 ? 0 : clampInt(score, 0, 100, 0),
    strengths: list(raw.strengths, 500, 4),
    gaps: list(raw.gaps, 500, 4),
    followUp: block(raw.followUp, 600),
  }
}

const mark = (value: unknown) => {
  const score = Number(value)
  return score > 0 ? Math.min(10, Math.round(score)) : 0
}

/**
 * The report of a one-on-one, or null when the AI marked nothing. The overall mark is the average of the answers', so it
 * can't disagree with them, and a question that wasn't answered gets nothing whatever the AI says.
 */
export function toVivaReport(
  raw: {
    summary: string
    answers: {
      question: string
      answer: string
      score: number
      feedback: string
      better: string
    }[]
    strengths: string[]
    mistakes: string[]
    improvements: string[]
    nextSteps: string[]
  },
  made: { id: string; model: string; createdAt: string }
): VivaReport | null {
  const answers = (Array.isArray(raw.answers) ? raw.answers : [])
    .map((item) => {
      const answer = block(item.answer, 2000)
      return {
        question: block(item.question, 800),
        answer,
        score: answer ? mark(item.score) : 0,
        feedback: block(item.feedback, 800),
        better: block(item.better, 1200),
      }
    })
    .filter((item) => item.question)
    .slice(0, 12)
  if (!answers.length) return null
  return {
    ...made,
    score: Math.round(
      answers.reduce((sum, item) => sum + item.score, 0) / answers.length
    ),
    summary: block(raw.summary, 1200),
    answers,
    strengths: list(raw.strengths, 500, 5),
    mistakes: list(raw.mistakes, 500, 6),
    improvements: list(raw.improvements, 500, 5),
    nextSteps: list(raw.nextSteps, 500, 4),
  }
}
