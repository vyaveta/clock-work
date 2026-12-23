import z from "zod"
import { askAboutFiles } from "@/features/documents/server/ask"
import { QUESTION } from "@/features/documents/types"
import { learningRoute } from "@/features/learning/server/route"

export const maxDuration = 60

const request = z.object({
  /** A file's id, or "all". */
  file: z.string().min(1).max(64),
  question: z
    .string()
    .trim()
    .min(1, "Ask a question.")
    .max(QUESTION, "That question is too long."),
  aim: z.enum(["explain", "points", "quiz"]).nullable().default(null),
  /** It will be read out, so it is kept short. */
  aloud: z.boolean().default(false),
})

/** Answers a question about someone's files, a line of JSON at a time (AnswerLine in features/documents/types.ts). */
export const POST = learningRoute(request, askAboutFiles)
