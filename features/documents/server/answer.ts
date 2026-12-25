import "server-only"
import { streamText } from "ai"
import { LEARNING_AI } from "@/features/learning/ai-providers"
import { resolveAi } from "@/features/learning/server/ai"
import { LearningError } from "@/features/learning/server/errors"
import type { ProviderId } from "@/features/learning/types"
import {
  chainFor,
  fail,
  switchedText,
  type Failure,
} from "@/features/pika/lib/chain"
import { explainAi } from "@/features/pika/server/explain-ai"
import { emptyAnswer } from "@/features/pika/server/failure"
import type { loadSetup } from "@/features/pika/server/setup"
import type { Message } from "@/features/pika/server/think"

/** Getting an answer out of the person's own AI services, word by word: the first in their list that has one. */

export type Speaker = {
  provider: ProviderId
  name: string
  credentialId: string
  model: string
}

type Setup = Awaited<ReturnType<typeof loadSetup>>

/** The person's AI services that can answer now, in their order. */
export function speakersOf({ settings, keys, statuses }: Setup) {
  const links = chainFor("think", settings.think, { keys, statuses }).flatMap(
    ({ service, slot, key, problem }) => {
      const model = slot.model ?? service.models?.[0]?.id
      return key && model
        ? [
            {
              resting: problem?.kind === "resting" ? problem.reason : null,
              speaker: {
                provider: service.id as ProviderId,
                name: service.name,
                credentialId: key.id,
                model,
              } satisfies Speaker,
            },
          ]
        : []
    }
  )
  const ready = links.filter(({ resting }) => !resting)
  // One that only had too much to do a moment ago is better than none.
  const usable = ready.length
    ? ready
    : links.filter(({ resting }) => resting === "busy")
  return {
    speakers: usable.map(({ speaker }) => speaker),
    why: links.length ? ("resting" as const) : ("none" as const),
    wasResting: new Set(
      usable.flatMap(({ resting, speaker }) =>
        resting ? [speaker.provider] : []
      )
    ),
  }
}

export type Request = {
  instructions: string
  messages: Message[]
  maxOutputTokens: number
}

/** The words of one service's answer as they come. Throws when it fails, also halfway. */
export async function* askAi(
  userId: string,
  speaker: Speaker,
  request: Request,
  signal: AbortSignal
): AsyncGenerator<string> {
  const { call } = await resolveAi(userId, speaker)
  const { stream } = streamText({
    ...call,
    instructions: request.instructions,
    messages: request.messages,
    maxOutputTokens: Math.min(
      request.maxOutputTokens,
      LEARNING_AI[speaker.provider].maxOutput
    ),
    // The next service is a better second try than the same one.
    maxRetries: 0,
    abortSignal: signal,
    // Thrown below. Left alone it would be printed, with the whole request in it.
    onError: () => {},
  })
  for await (const part of stream) {
    if (part.type === "text-delta") yield part.text
    else if (part.type === "error") throw part.error
    else if (part.type === "abort") throw signal.reason
  }
}

/** Takes out what some models think aloud before they answer, also when a tag arrives in pieces. */
export function withoutThoughts() {
  let thinking = false
  let held = ""
  return (text: string): string => {
    held += text
    let said = ""
    for (;;) {
      const tag = thinking ? "</think>" : "<think>"
      const at = held.toLowerCase().indexOf(tag)
      if (at < 0) {
        let half = Math.min(tag.length - 1, held.length)
        while (half && !tag.startsWith(held.slice(-half).toLowerCase())) half--
        const whole = held.length - half
        if (!thinking) said += held.slice(0, whole)
        held = held.slice(whole)
        return said
      }
      if (!thinking) said += held.slice(0, at)
      held = held.slice(at + tag.length)
      thinking = !thinking
    }
  }
}

/** A service that hasn't said a word by then is passed over, when there is another. */
const FIRST_WORD_MS = 22_000
/** Not worth asking anyone else with less than this left. */
const LEAST_MS = 3_000

export type Said =
  | { kind: "start"; speaker: Speaker }
  | { kind: "text"; text: string }
  /** What was said so far doesn't count: another service starts again. */
  | { kind: "switched"; note: string }

export type Outcome =
  | { by: Speaker; text: string }
  /** Nobody answered. Without failures, the person left before anyone could. */
  | { by: null; failures: Failure[] }

/**
 * Asks each service in turn until one answers. When the time is up, or the person leaves, what was said by then is
 * the answer.
 */
export async function* answerFrom(
  speakers: Speaker[],
  open: (speaker: Speaker, signal: AbortSignal) => AsyncIterable<string>,
  {
    left,
    until,
    onFailure,
    firstWordMs = FIRST_WORD_MS,
  }: {
    /** Aborted when the person leaves. */
    left: AbortSignal
    /** When there has to be an answer, as `Date.now()` counts. */
    until: number
    onFailure: (speaker: Speaker, failure: Failure) => void
    firstWordMs?: number
  }
): AsyncGenerator<Said, Outcome> {
  const failures: Failure[] = []
  for (const [index, speaker] of speakers.entries()) {
    const next = speakers[index + 1]
    const time = until - Date.now()
    if (left.aborted || (failures.length && time < LEAST_MS)) break

    const stop = new AbortController()
    const leave = () => stop.abort(new DOMException("Left", "AbortError"))
    left.addEventListener("abort", leave, { once: true })
    const stopAfter = (ms: number) =>
      setTimeout(
        () =>
          stop.abort(fail("busy", `${speaker.name} took too long to answer.`)),
        ms
      )
    let timer = stopAfter(next ? Math.min(time, firstWordMs) : time)
    const clean = withoutThoughts()
    let text = ""
    yield { kind: "start", speaker }
    try {
      for await (const piece of open(speaker, stop.signal)) {
        const words = text ? clean(piece) : clean(piece).trimStart()
        if (!words) continue
        if (!text) {
          clearTimeout(timer)
          timer = stopAfter(until - Date.now())
        }
        text += words
        yield { kind: "text", text: words }
      }
      if (!text.trim()) throw emptyAnswer(speaker.name)
      return { by: speaker, text }
    } catch (error) {
      if (stop.signal.aborted && text.trim())
        return { by: speaker, text: `${text.trimEnd()} …` }
      if (left.aborted) break
      const { failure } = explainAi(
        speaker.name,
        stop.signal.aborted ? stop.signal.reason : error
      )
      onFailure(speaker, failure)
      failures.push(failure)
      if (next && until - Date.now() >= LEAST_MS)
        yield {
          kind: "switched",
          note: switchedText(speaker.name, failure.reason, next.name),
        }
      // Half an answer is better than none.
      else if (text.trim()) return { by: speaker, text: `${text.trimEnd()} …` }
    } finally {
      clearTimeout(timer)
      left.removeEventListener("abort", leave)
    }
  }
  return { by: null, failures }
}

const LOST = "Pika lost the thread. Try again."

/** What the first AI says that keeps to the form it was asked for, for an answer that is needed as a whole. */
export async function firstReply<T>(
  speakers: Speaker[],
  ask: (speaker: Speaker, signal: AbortSignal) => AsyncIterable<string>,
  /** Null for an answer that can't be used. */
  read: (answer: string) => T | null,
  {
    until,
    onFailure,
  }: {
    until: number
    onFailure: (speaker: Speaker, failure: Failure) => void
  }
): Promise<{ by: Speaker; said: T; note: string }> {
  const nobodyLeaves = new AbortController().signal
  let left = speakers
  let note = ""
  while (left.length) {
    const answers = answerFrom(left, ask, {
      left: nobodyLeaves,
      until,
      onFailure,
    })
    let step = await answers.next()
    for (; !step.done; step = await answers.next())
      if (step.value.kind === "switched") note = step.value.note
    const { value } = step
    if (!value.by)
      throw new LearningError(value.failures.at(-1)?.message ?? LOST, 503)
    const said = read(value.text)
    if (said) return { by: value.by, said, note }
    left = left.slice(left.indexOf(value.by) + 1)
  }
  throw new LearningError(LOST, 503)
}
