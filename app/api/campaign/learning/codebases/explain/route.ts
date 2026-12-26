import z from "zod"
import { explain } from "@/features/codebases/server/explain"
import { LEVELS } from "@/features/codebases/types"
import { learningRoute } from "@/features/learning/server/route"

export const maxDuration = 60

const request = z.object({
  id: z.string().min(1).max(60),
  /** What to explain (features/codebases/lib/targets.ts). */
  target: z.string().min(1).max(1200),
  level: z.enum(LEVELS),
})

/** Explains a part of someone's code, a line of JSON at a time (ExplainLine in features/codebases/types.ts). */
export const POST = learningRoute(request, explain)
