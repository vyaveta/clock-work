import z from "zod"
import { PROVIDER_IDS } from "@/features/learning/ai-providers"
import {
  daysBetween,
  isDay,
  isPlausibleToday,
} from "@/features/learning/lib/dates"
import { PLAN_LIMITS } from "@/features/learning/options"
import { learningRoute } from "@/features/learning/server/route"
import { createPlan } from "@/features/learning/server/service"

// A whole roadmap from a slow model.
export const maxDuration = 60

const newPlan = z
  .object({
    subject: z
      .string()
      .trim()
      .min(2, "Say what you want to learn.")
      .max(PLAN_LIMITS.subject),
    goal: z.string().trim().max(PLAN_LIMITS.goal).default(""),
    known: z.string().trim().max(PLAN_LIMITS.known).default(""),
    level: z.enum(["beginner", "intermediate", "advanced"]),
    depth: z.enum(["overview", "standard", "deep"]),
    weeklyHours: z.number().min(PLAN_LIMITS.minHours).max(PLAN_LIMITS.maxHours),
    targetDate: z.string().refine(isDay, "Choose a real date.").nullable(),
    ai: z.object({
      provider: z.enum(PROVIDER_IDS),
      model: z.string().min(1, "Choose a model.").max(160),
      credentialId: z.string().max(64).nullable(),
    }),
    today: z
      .string()
      .refine((day) => isPlausibleToday(day), "Check the date on your device."),
  })
  .refine(
    (plan) => !plan.targetDate || daysBetween(plan.today, plan.targetDate) >= 0,
    "Choose a target date that is today or later."
  )

/** Asks the chosen AI for the roadmap of a subject and saves it as a new plan. */
export const POST = learningRoute(newPlan, async (userId, input) => ({
  plan: await createPlan(userId, input),
}))
