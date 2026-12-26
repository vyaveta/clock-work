import z from "zod"
import { askAboutCode } from "@/features/codebases/server/ask"
import { LEVELS, QUESTION } from "@/features/codebases/types"
import { learningRoute } from "@/features/learning/server/route"

export const maxDuration = 60

const request = z.object({
  id: z.string().min(1).max(60),
  question: z
    .string()
    .trim()
    .min(1, "Ask a question.")
    .max(QUESTION, "That question is too long."),
  level: z.enum(LEVELS),
  /** What is open on the page (features/codebases/lib/targets.ts). */
  about: z.string().min(1).max(1200).nullable().default(null),
  aloud: z.boolean().default(false),
})

/** Answers a question about someone's code, a line of JSON at a time (AnswerLine in features/documents/types.ts). */
export const POST = learningRoute(request, askAboutCode)
