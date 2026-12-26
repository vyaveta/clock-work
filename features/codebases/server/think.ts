import "server-only"
import {
  answerFrom,
  askAi,
  speakersOf,
  type Request,
  type Said,
  type Speaker,
} from "@/features/documents/server/answer"
import { LearningError } from "@/features/learning/server/errors"
import type { loadSetup } from "@/features/pika/server/setup"
import { rest, wake } from "@/features/pika/server/state"

/** Asking the AI services that someone has set up for Pika, each with a key of their own. */

/** An answer has to be there before the platform ends the request, with time left to keep it. */
export const ANSWER_WITHIN_MS = 48_000

export type Setup = Awaited<ReturnType<typeof loadSetup>>
export type Ais = ReturnType<typeof speakersOf>

/** Those that can answer now. Without any, it is said what to do about that. */
export function aisOf(setup: Setup): Ais {
  const ais = speakersOf(setup)
  if (ais.speakers.length) return ais
  throw ais.why === "none"
    ? new LearningError(
        "Connect an AI first. Gemini and Groq have a free tier."
      )
    : new LearningError(
        "The AI you use has run out for now. Pika's settings show when it is back.",
        503
      )
}

/** Writes down which services failed, so that they aren't asked again right away. */
export function restingFor(userId: string) {
  const resting: Promise<void>[] = []
  return {
    onFailure: (
      { provider, credentialId }: Speaker,
      failure: Parameters<typeof rest>[4]
    ) => {
      resting.push(rest(userId, "think", provider, credentialId, failure))
    },
    /** The page asks which services are left as soon as the answer ends, so this is waited for. */
    noted: () => Promise.all(resting),
  }
}

/** One that was resting has answered. */
export function awake(userId: string, { wasResting }: Ais, by: Speaker) {
  if (wasResting.has(by.provider)) void wake(userId, "think", by.provider)
}

/** An answer word by word, and in the end who gave it. Without one, why: null when it was the person who left. */
export async function* tell(
  userId: string,
  ais: Ais,
  request: (speaker: Speaker) => Request,
  { left, until }: { left: AbortSignal; until: number }
): AsyncGenerator<
  Said,
  { by: Speaker; text: string } | { by: null; why: string | null }
> {
  const { onFailure, noted } = restingFor(userId)
  const outcome = yield* answerFrom(
    ais.speakers,
    (speaker, signal) => askAi(userId, speaker, request(speaker), signal),
    { left, until, onFailure }
  )
  await noted()
  if (!outcome.by)
    return { by: null, why: outcome.failures.at(-1)?.message ?? null }
  awake(userId, ais, outcome.by)
  return outcome
}
