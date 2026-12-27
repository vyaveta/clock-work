/** Asking the server to run one of the person's services. A failure comes back as a ServiceError. */
import { fail, ServiceError, type Failure, type Link } from "../lib/chain"
import type { VivaLine } from "@/features/learning/types"
import type { Thought, View } from "../lib/prompt"

async function ask(
  what: "chat" | "speak" | "listen" | "live" | "viva",
  body: FormData | object,
  signal?: AbortSignal
): Promise<Response> {
  const form = body instanceof FormData
  let response: Response
  try {
    response = await fetch(`/api/pika/${what}`, {
      method: "POST",
      headers: form ? undefined : { "Content-Type": "application/json" },
      body: form ? body : JSON.stringify(body),
      signal,
    })
  } catch (error) {
    if (signal?.aborted) throw error
    throw fail("busy", "The app could not be reached. Check your connection.")
  }
  if (response.ok) return response
  const answer = (await response.json().catch(() => null)) as {
    failure?: Failure
  } | null
  throw answer?.failure
    ? new ServiceError(answer.failure)
    : fail("busy", "Something went wrong. Try again.")
}

/** The service a link stands for, as every route takes it. */
const slotOf = ({ slot, key }: Link) => ({
  service: slot.service,
  credentialId: key?.id ?? null,
  model: slot.model,
})

export type Message = { role: "user" | "assistant"; content: string }

export async function askToThink(
  link: Link,
  messages: Message[],
  view: View,
  signal?: AbortSignal
): Promise<Thought> {
  const response = await ask(
    "chat",
    { ...slotOf(link), messages, view },
    signal
  )
  return (await response.json()) as Thought
}

export async function askToSpeak(
  link: Link,
  text: string,
  { language, speed }: { language: string; speed: number },
  signal?: AbortSignal
): Promise<ArrayBuffer> {
  const response = await ask(
    "speak",
    { ...slotOf(link), voice: link.slot.voice, text, language, speed },
    signal
  )
  return response.arrayBuffer()
}

export async function askToListen(
  link: Link,
  recording: Uint8Array<ArrayBuffer>,
  { language, learning }: { language: string; learning?: boolean },
  signal?: AbortSignal
): Promise<string> {
  const form = new FormData()
  form.set("audio", new File([recording], "speech.wav", { type: "audio/wav" }))
  form.set("options", JSON.stringify({ ...slotOf(link), language, learning }))
  const response = await ask("listen", form, signal)
  const { text } = (await response.json()) as { text: string }
  return text
}

export async function askForLive(
  link: Link,
  view: View,
  language: string,
  signal?: AbortSignal
): Promise<{ token: string; model: string }> {
  const response = await ask(
    "live",
    { ...slotOf(link), voice: link.slot.voice, language, view },
    signal
  )
  return (await response.json()) as { token: string; model: string }
}

/** The same for a one-on-one about a topic, where Pika is the examiner. */
export async function askForViva(
  link: Link,
  about: {
    planId: string
    topicId: string
    said: VivaLine[]
    language: string
  },
  signal?: AbortSignal
): Promise<{ token: string; model: string }> {
  const response = await ask(
    "viva",
    { ...slotOf(link), voice: link.slot.voice, ...about },
    signal
  )
  return (await response.json()) as { token: string; model: string }
}
