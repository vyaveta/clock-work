import "server-only"
import { generateText } from "ai"
import { extractJson } from "@/features/learning/lib/json"
import { resolveAi } from "@/features/learning/server/ai"
import type { ProviderId } from "@/features/learning/types"
import { chatPrompt, readThought, type Thought, type View } from "../lib/prompt"
import { explainAi } from "./explain-ai"
import { emptyAnswer } from "./failure"

export type Message = { role: "user" | "assistant"; content: string }

/** Asks an AI what to say and what to do, on the person's own key. */
export async function think(
  userId: string,
  ai: {
    provider: ProviderId
    name: string
    credentialId: string
    model: string
  },
  { messages, view }: { messages: Message[]; view: View }
): Promise<Thought> {
  try {
    const { call } = await resolveAi(userId, ai)
    const { text } = await generateText({
      ...call,
      instructions: chatPrompt(view),
      messages,
      // Room for a long workflow, and for the models that think before they answer.
      maxOutputTokens: 1500,
      // The next service is a better second try than the same one.
      maxRetries: 0,
      abortSignal: AbortSignal.timeout(30_000),
    })
    const answer = text.replace(/<think>[\s\S]*?<\/think>/gi, "")
    const thought = readThought(extractJson(answer), answer)
    if (!thought) throw emptyAnswer(ai.name)
    return thought
  } catch (error) {
    throw explainAi(ai.name, error)
  }
}
