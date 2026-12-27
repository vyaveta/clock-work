import z from "zod"
import { LearningError } from "@/features/learning/server/errors"
import { vivaCall } from "@/features/learning/server/service"
import { saidShape } from "@/features/learning/server/viva-shape"
import { fail } from "@/features/pika/lib/chain"
import { liveVoice, openLive } from "@/features/pika/server/live"
import {
  pikaRoute,
  readInput,
  slotShape,
  withService,
} from "@/features/pika/server/route"
import { LANGUAGE } from "@/features/pika/settings"

export const maxDuration = 30

const id = z.string().min(1).max(64)
const input = slotShape.extend({
  voice: z.string().max(40).nullable(),
  language: z.string().max(20).regex(LANGUAGE).or(z.literal("")),
  planId: id,
  topicId: id,
  said: saidShape,
})

/** Like a live conversation, but Pika is the examiner on one topic. What it may do is decided here, not in the browser. */
export const POST = pikaRoute(async (userId, request) => {
  const { voice, language, planId, topicId, said, ...slot } = readInput(
    input,
    await request.json().catch(() => null)
  )
  const exam = await vivaCall(userId, planId, topicId, said, language).catch(
    (error) => {
      throw error instanceof LearningError
        ? fail("refused", error.message)
        : error
    }
  )
  const door = await withService(userId, "live", slot, (key, _, model) =>
    openLive({ key: key.value, model, voice: liveVoice(voice), ...exam })
  )
  return Response.json(door, { headers: { "Cache-Control": "no-store" } })
}, ["/campaigns/learning"])
