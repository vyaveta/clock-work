import "server-only"
import { generateText } from "ai"
import { resolveAi } from "@/features/learning/server/ai"
import { explainAi } from "@/features/pika/server/explain-ai"
import { RECEIPT_PROMPT, readSeen } from "../lib/receipt"
import type { Reader } from "../lib/sight"
import type { Seen } from "../types"

/** Reading a screenshot with the first of someone's AI services that can. */

/** One service gets this long. A picture is usually read in two to five seconds. */
const READ_WITHIN_MS = 14_000

export type Look = {
  seen: Seen | null
  /** Why nobody could read it, for the person. */
  problem: string
}

export async function look(
  userId: string,
  image: { type: string; bytes: Buffer },
  {
    readers,
    today,
    currency,
    until,
  }: { readers: Reader[]; today: string; currency: string; until: number }
): Promise<Look> {
  let problem =
    "I can't see pictures yet. A free Gemini or Groq key gives me eyes: add one under Credentials."
  for (const reader of readers) {
    const time = Math.min(READ_WITHIN_MS, until - Date.now())
    if (time < 2_000) break
    try {
      const { call } = await resolveAi(userId, reader)
      const { text } = await generateText({
        ...call,
        instructions: RECEIPT_PROMPT,
        messages: [
          {
            role: "user",
            content: [
              { type: "file", mediaType: image.type, data: image.bytes },
              { type: "text", text: "Read this picture." },
            ],
          },
        ],
        // Some think first, and that counts too.
        maxOutputTokens: 1500,
        // The next service is a better second try than the same one.
        maxRetries: 0,
        abortSignal: AbortSignal.timeout(time),
      })
      const seen = readSeen(text, { today, currency, by: reader.name })
      if (seen) return { seen, problem: "" }
      problem = `${reader.name} couldn't make sense of that picture.`
    } catch (error) {
      problem = explainAi(reader.name, error).failure.message
    }
  }
  return { seen: null, problem }
}
