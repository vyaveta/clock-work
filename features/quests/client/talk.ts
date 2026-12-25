/**
 * The talk with Pika about someone's life: typing or talking, and an answer with what Pika suggests. It hears and
 * speaks with the services set up for Pika. It knows nothing of React, so it can be tested with stand-ins.
 */
import type { TalkEnv as VoiceEnv } from "@/features/documents/client/talk"
import type { Listening } from "@/features/pika/client/listen"
import type { Phase } from "@/features/pika/client/session"
import type { Saying } from "@/features/pika/client/speak"
import {
  failureOf,
  switchedText,
  type Failure,
  type Link,
} from "@/features/pika/lib/chain"
import type { TalkMessage } from "../types"

export type Line = TalkMessage & {
  /** Still being thought about. */
  writing?: boolean
  /** A quiet line about something that changed, like another service taking over. */
  note?: boolean
}

export type TalkState = {
  phase: Phase
  lines: Line[]
  /** The words as they are being said. */
  heard: string
  /** The answer that is being read out. */
  reading: number | null
  /** What was said last and got no answer. */
  failed: string | null
}

export type TalkEnv = Omit<VoiceEnv, "ask"> & {
  say: (
    text: string,
    signal: AbortSignal
  ) => Promise<{ said: TalkMessage; answer: TalkMessage; note: string }>
}

export const START: TalkState = {
  phase: "idle",
  lines: [],
  heard: "",
  reading: null,
  failed: null,
}

export function createTalk(env: TalkEnv) {
  let state = START
  const listeners = new Set<() => void>()
  let asking: AbortController | null = null
  let saying: Saying | null = null
  let listening: Listening | null = null
  /** Goes up with every request. Work for an older one stops as soon as it notices. */
  let current = 0
  /** Lines from the server count up from 1, and those that are only here down from -1. */
  let lastId = 0

  function set(patch: Partial<TalkState>) {
    state = { ...state, ...patch }
    env.hush(state.phase !== "idle" && state.phase !== "thinking")
    listeners.forEach((listener) => listener())
  }
  const stale = (mine: number) => mine !== current
  const without = (...ids: number[]) =>
    state.lines.filter(({ id }) => !ids.includes(id))
  const noted = (text: string): Line => ({
    id: --lastId,
    who: "pika",
    text,
    note: true,
  })

  /** Stops whatever is going on, for a new request. */
  function begin() {
    asking?.abort()
    saying?.stop()
    listening?.cancel()
    asking = saying = listening = null
    if (state.lines.some(({ writing }) => writing))
      set({ lines: state.lines.filter(({ writing }) => !writing) })
    return ++current
  }

  const failing =
    (job: "listen" | "speak") =>
    (link: Link, failure: Failure, next: Link | null) => {
      env.onFail(job, link, failure)
      if (next)
        set({
          lines: [
            ...state.lines,
            noted(
              switchedText(link.service.name, failure.reason, next.service.name)
            ),
          ],
        })
    }

  /** False when something else began in the meantime. */
  async function sayAloud(id: number, text: string, mine: number) {
    const { language, speed } = env.settings
    set({ phase: "speaking", reading: id })
    saying = env.speak(text, {
      links: env.links("speak"),
      language,
      speed,
      onFail: failing("speak"),
    })
    await saying.done
    if (stale(mine)) return false
    saying = null
    set({ phase: "idle", reading: null })
    return true
  }

  /** Says something to Pika. `spoken`: aloud, so the answer is as well. */
  async function say(
    text: string,
    { spoken = false }: { spoken?: boolean } = {}
  ): Promise<void> {
    const words = text.trim()
    if (!words) return
    if (!spoken) env.unlock()
    env.alone()
    const mine = begin()
    const { replies, handsFree } = env.settings
    const aloud =
      (replies === "always" || (replies === "voice" && spoken)) &&
      env.links("speak").length > 0
    const [question, thinking] = [--lastId, --lastId]
    set({
      phase: "thinking",
      heard: "",
      reading: null,
      failed: null,
      lines: [
        ...state.lines,
        { id: question, who: "you", text: words },
        { id: thinking, who: "pika", text: "", writing: true },
      ],
    })
    const stopping = new AbortController()
    asking = stopping
    try {
      const { said, answer, note } = await env.say(words, stopping.signal)
      if (stale(mine)) return
      asking = null
      set({
        phase: "idle",
        lines: [
          ...without(question, thinking),
          said,
          ...(note ? [noted(note)] : []),
          answer,
        ],
      })
      // Someone in danger should be able to read it in their own time.
      if (!aloud || answer.care) return
      if (!(await sayAloud(answer.id, answer.text, mine))) return
      // It asked something back, or the person wants to keep talking: no need to press the button again.
      if (spoken && (handsFree || /\?\s*$/.test(answer.text))) await hear(true)
    } catch (error) {
      if (stale(mine)) return
      asking = null
      set({
        phase: "idle",
        failed: words,
        lines: [
          ...without(thinking),
          noted(
            error instanceof Error && error.message
              ? error.message
              : "Something went wrong. Try again."
          ),
        ],
      })
    }
  }

  /** Listens to one thing. `again`: by itself after an answer, where silence means that there is nothing more. */
  async function hear(again = false): Promise<void> {
    env.alone()
    const mine = begin()
    set({ phase: "opening", heard: "", reading: null })
    const hearing = env.listen(
      {
        links: env.links("listen"),
        language: env.settings.language,
        onFail: failing("listen"),
      },
      {
        onWords: (heard) => {
          if (!stale(mine)) set({ heard })
        },
        onPhase: (phase) => {
          if (!stale(mine)) set({ phase })
        },
      }
    )
    listening = hearing
    const quiet = (text?: string) =>
      set({
        phase: "idle",
        heard: "",
        ...(text ? { lines: [...state.lines, noted(text)] } : {}),
      })
    try {
      const words = await hearing.words
      if (stale(mine)) return
      listening = null
      if (words) return await say(words, { spoken: true })
      quiet(again ? "" : "I didn't hear anything. Is the right microphone on?")
    } catch (error) {
      if (stale(mine)) return
      listening = null
      quiet(failureOf(error).message)
    }
  }

  function stop() {
    begin()
    set({ phase: "idle", heard: "", reading: null })
  }

  return {
    state: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    say,
    stop,
    /** Says the last thing again, after it got no answer. */
    again() {
      const { failed } = state
      if (!failed) return
      const at = state.lines.findLastIndex(({ who }) => who === "you")
      set({ lines: state.lines.slice(0, at) })
      void say(failed)
    },
    /** The microphone button. */
    toggleMic() {
      env.unlock()
      // Enough said: use it.
      if (state.phase === "listening" && listening) return listening.finish()
      if (state.phase === "opening" || state.phase === "hearing") return stop()
      void hear()
    },
    /** Reads an answer out, or stops reading it. */
    async readAloud(id: number) {
      if (state.reading === id) return stop()
      const line = state.lines.find((one) => one.id === id)
      if (!line?.text) return
      env.unlock()
      env.alone()
      await sayAloud(id, line.text, begin())
    },
    /** What was said before. Whatever is on the screen already stays below it. */
    load(messages: TalkMessage[]) {
      const known = new Set(messages.map(({ id }) => id))
      set({
        lines: [...messages, ...state.lines.filter(({ id }) => !known.has(id))],
      })
    },
    /** Marks suggestions as taken. */
    took: (id: number, items: string[]) =>
      set({
        lines: state.lines.map((line) =>
          line.id === id && line.offer
            ? {
                ...line,
                offer: {
                  ...line.offer,
                  taken: [...new Set([...line.offer.taken, ...items])],
                },
              }
            : line
        ),
      }),
    clear() {
      stop()
      set({ lines: [], failed: null })
    },
  }
}

export type Talk = ReturnType<typeof createTalk>
