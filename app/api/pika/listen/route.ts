import z from "zod"
import { fail } from "@/features/pika/lib/chain"
import { heardText, TRANSCRIBERS } from "@/features/pika/server/listen"
import {
  pikaRoute,
  readInput,
  slotShape,
  withService,
} from "@/features/pika/server/route"
import { LANGUAGE } from "@/features/pika/settings"
import { VOICE_PAGES } from "@/features/sidebar/lib/hidden"

export const maxDuration = 60

/** About two minutes of the sound Pika records. */
const LARGEST = 4_000_000

const input = slotShape.extend({
  language: z.string().max(20).regex(LANGUAGE).or(z.literal("")),
  learning: z.boolean().default(false),
})

/** Turns a recording into words. It is sent as a form: the sound, and which service hears it. */
export const POST = pikaRoute(async (userId, request) => {
  const form = await request.formData().catch(() => null)
  const sound = form?.get("audio")
  if (!(sound instanceof File) || !sound.size || sound.size > LARGEST)
    throw fail("refused", "That recording could not be read.")
  let options: unknown = null
  try {
    options = JSON.parse(String(form?.get("options")))
  } catch {
    // Refused below, like any other request that can't be read.
  }
  const { language, learning, ...slot } = readInput(input, options)
  const audio = new Uint8Array(await sound.arrayBuffer())
  const text = await withService(
    userId,
    "listen",
    slot,
    (key, service, model) => {
      const transcribe = TRANSCRIBERS[service.id]
      if (!transcribe)
        throw fail("refused", `${service.name} can't listen from here.`)
      return transcribe({ key: key.value, audio, model, language, learning })
    }
  )
  return Response.json({ text: heardText(text) })
}, VOICE_PAGES)
