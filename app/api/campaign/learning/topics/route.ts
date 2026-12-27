import z from "zod"
import { isPlausibleToday } from "@/features/learning/lib/dates"
import { PLAN_LIMITS } from "@/features/learning/options"
import { learningRoute } from "@/features/learning/server/route"
import {
  askTutor,
  askViva,
  breakDown,
  explainTopic,
  lessonFor,
  markViva,
  quizFor,
} from "@/features/learning/server/service"
import { saidShape } from "@/features/learning/server/viva-shape"

export const maxDuration = 60

const id = z.string().min(1).max(64)
const topic = { planId: id, topicId: id }
const today = z
  .string()
  .refine((day) => isPlausibleToday(day), "Check the date on your device.")

const request = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("lesson"),
    ...topic,
    today,
    regenerate: z.boolean().default(false),
  }),
  z.object({
    action: z.literal("quiz"),
    ...topic,
    fresh: z.boolean().default(false),
  }),
  z.object({ action: z.literal("breakdown"), ...topic }),
  z.object({
    action: z.literal("explain"),
    ...topic,
    today,
    explanation: z
      .string()
      .trim()
      .min(20, "Write a few sentences first.")
      .max(PLAN_LIMITS.explanation),
  }),
  z.object({
    action: z.literal("viva-question"),
    ...topic,
    said: saidShape,
  }),
  z.object({
    action: z.literal("viva-report"),
    ...topic,
    today,
    said: saidShape,
  }),
  z.object({
    action: z.literal("ask"),
    ...topic,
    question: z
      .string()
      .trim()
      .min(1, "Ask a question.")
      .max(PLAN_LIMITS.question),
    history: z
      .array(
        z.object({
          role: z.enum(["you", "tutor"]),
          text: z.string().max(20_000),
        })
      )
      .max(20)
      .default([]),
  }),
])

/** Everything the AI does for one topic: lesson, quiz, smaller parts, checking an explanation, questions both ways. */
export const POST = learningRoute(request, async (userId, input) => {
  switch (input.action) {
    case "lesson":
      return lessonFor(
        userId,
        input.planId,
        input.topicId,
        input.today,
        input.regenerate
      )
    case "quiz":
      return {
        quiz: await quizFor(userId, input.planId, input.topicId, input.fresh),
      }
    case "breakdown":
      return { plan: await breakDown(userId, input.planId, input.topicId) }
    case "explain":
      return explainTopic(
        userId,
        input.planId,
        input.topicId,
        input.explanation,
        input.today
      )
    case "viva-question":
      return askViva(userId, input.planId, input.topicId, input.said)
    case "viva-report":
      return markViva(
        userId,
        input.planId,
        input.topicId,
        input.said,
        input.today
      )
    case "ask":
      return {
        answer: await askTutor(
          userId,
          input.planId,
          input.topicId,
          input.question,
          input.history
        ),
      }
  }
})
