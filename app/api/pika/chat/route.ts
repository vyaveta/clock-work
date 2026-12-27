import z from "zod"
import type { ProviderId } from "@/features/learning/types"
import { viewShape } from "@/features/pika/lib/prompt"
import {
  pikaRoute,
  readInput,
  slotShape,
  withService,
} from "@/features/pika/server/route"
import { think } from "@/features/pika/server/think"

export const maxDuration = 60

const input = slotShape.extend({
  /** The last few things said, and what came of what the AI did for them so far. The newest is at the end. */
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().trim().min(1).max(6000),
      })
    )
    .min(1)
    .max(30),
  view: viewShape,
})

/** Asks one AI what to say and do. */
export const POST = pikaRoute(async (userId, request) => {
  const { messages, view, ...slot } = readInput(
    input,
    await request.json().catch(() => null)
  )
  const thought = await withService(
    userId,
    "think",
    slot,
    (key, service, model) =>
      think(
        userId,
        {
          provider: service.id as ProviderId,
          name: service.name,
          credentialId: key.id,
          model,
        },
        { messages, view }
      )
  )
  return Response.json(thought)
}, ["/pika"])
