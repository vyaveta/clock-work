import z from "zod"
import { fail } from "@/features/pika/lib/chain"
import {
  pikaRoute,
  readInput,
  slotShape,
  withService,
} from "@/features/pika/server/route"
import { SPEAKERS } from "@/features/pika/server/speak"
import { countGoogleCharacters } from "@/features/pika/server/state"
import { usualVoice } from "@/features/pika/server/voices"
import { LANGUAGE } from "@/features/pika/settings"
import { VOICE_PAGES } from "@/features/sidebar/lib/hidden"

export const maxDuration = 60

const input = slotShape.extend({
  voice: z.string().trim().min(1).max(200).nullable(),
  text: z.string().trim().min(1).max(1500),
  language: z.string().max(20).regex(LANGUAGE).or(z.literal("")),
  speed: z.number().min(0.7).max(1.5),
})

/** Turns a sentence or two into sound. */
export const POST = pikaRoute(async (userId, request) => {
  const { text, voice, language, speed, ...slot } = readInput(
    input,
    await request.json().catch(() => null)
  )
  const { audio, type } = await withService(
    userId,
    "speak",
    slot,
    async (key, service, model) => {
      const speak = SPEAKERS[service.id]
      if (!speak || text.length > (service.limit ?? 0))
        throw fail("refused", `${service.name} can't say that.`)
      const chosen =
        voice ?? (await usualVoice(service, key.value, key.id, language))
      if (service.id === "google")
        await countGoogleCharacters(userId, chosen, text.length)
      return speak({ key: key.value, text, model, voice: chosen, speed })
    }
  )
  return new Response(audio, {
    headers: { "Content-Type": type, "Cache-Control": "no-store" },
  })
}, VOICE_PAGES)
