import z from "zod"
import {
  liveFunctions,
  livePrompt,
  viewShape,
} from "@/features/pika/lib/prompt"
import { openLive } from "@/features/pika/server/live"
import {
  pikaRoute,
  readInput,
  slotShape,
  withService,
} from "@/features/pika/server/route"
import { serviceFor } from "@/features/pika/services"
import { LANGUAGE } from "@/features/pika/settings"

export const maxDuration = 30

const VOICES = serviceFor("live", "gemini")!.voices as { id: string }[]

const input = slotShape.extend({
  voice: z.string().max(40).nullable(),
  language: z.string().max(20).regex(LANGUAGE).or(z.literal("")),
  view: viewShape,
})

/** Gives the browser a token to start one live conversation with. The key stays here. */
export const POST = pikaRoute(async (userId, request) => {
  const { voice, language, view, ...slot } = readInput(
    input,
    await request.json().catch(() => null)
  )
  const door = await withService(userId, "live", slot, (key, _, model) =>
    openLive({
      key: key.value,
      model,
      voice: VOICES.find((item) => item.id === voice)?.id ?? VOICES[0].id,
      instructions: livePrompt(view, language),
      functions: liveFunctions(view.admin),
    })
  )
  return Response.json(door, { headers: { "Cache-Control": "no-store" } })
})
