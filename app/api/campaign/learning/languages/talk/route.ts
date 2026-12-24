import z from "zod"
import { talk } from "@/features/languages/server/talk"
import { learningRoute } from "@/features/learning/server/route"

// The next AI is asked when the first one can't answer.
export const maxDuration = 60

const request = z.object({
  language: z.string().min(1).max(20),
  scene: z.string().min(1).max(20),
  turns: z
    .array(
      z.object({
        who: z.enum(["you", "pika"]),
        text: z.string().trim().min(1).max(2000),
      })
    )
    .max(40),
})

/** Pika's next line in a conversation. Everything else about learning languages is in the route above this one. */
export const POST = learningRoute(request, talk)
