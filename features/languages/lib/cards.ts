/** When a word comes back: the same growing gaps as the lessons of a learning plan. "Today" is always passed in. */
import { addDays } from "@/features/learning/lib/dates"
import {
  firstReview,
  nextReview,
  REVIEW_INTERVALS,
} from "@/features/learning/lib/schedule"
import type { Answer, Card } from "../types"

export type Progress = Pick<Card, "review" | "learnedOn" | "lapses">

/** From here on a word counts as known. One that was known before is only asked about once more, in a month. */
export const KNOWN_STAGE = 4

/** A word after it was answered. The same object when nothing changed, so an answer sent twice counts once. */
export function answered<T extends Progress>(
  card: T,
  answer: Answer,
  today: string
): T {
  const { review } = card
  if (answer === "already")
    return {
      ...card,
      review: {
        stage: KNOWN_STAGE,
        due: addDays(today, REVIEW_INTERVALS[KNOWN_STAGE]),
        last: today,
      },
    }
  if (!review)
    return answer === "knew"
      ? { ...card, review: firstReview(today), learnedOn: today }
      : card
  if (answer === "missed")
    // It comes back tomorrow already.
    return review.stage === 0 && review.due > today
      ? card
      : {
          ...card,
          review: nextReview(review, false, today),
          lapses: card.lapses + 1,
        }
  return review.due <= today
    ? { ...card, review: nextReview(review, true, today) }
    : card
}

/** A word that went wrong in practice comes back tomorrow. How well it is known stays as it is. */
export function soonAgain<T extends Progress>(card: T, today: string): T {
  const tomorrow = addDays(today, 1)
  return card.review && card.review.due > tomorrow
    ? { ...card, review: { ...card.review, due: tomorrow } }
    : card
}

export type Standing = "new" | "learning" | "known"

/** How far a word has got. Known: remembered after more than two weeks. */
export const standingOf = ({ review }: Progress): Standing =>
  !review ? "new" : review.stage >= KNOWN_STAGE ? "known" : "learning"

/** New words still to come today. */
export const freshLeft = (
  { perDay, fresh }: { perDay: number; fresh: Record<string, number> },
  today: string
) => Math.max(0, perDay - (fresh[today] ?? 0))

/** Words to look at again by `day`. */
export const dueBy = (due: Record<string, number>, day: string) =>
  Object.entries(due).reduce(
    (sum, [on, count]) => (on <= day ? sum + count : sum),
    0
  )
