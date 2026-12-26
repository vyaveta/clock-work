/**
 * One conversation about a file: asking, by typing or by talking, and getting the answer word by word, on the screen
 * or aloud. It hears and speaks with the services set up for Pika. It knows nothing of React, so it can be tested
 * with stand-ins for the microphone, the voices and the server.
 */
import {
  failureOf,
  switchedText,
  type Failure,
  type Link,
} from "@/features/pika/lib/chain"
import type { Listening } from "@/features/pika/client/listen"
import type { Phase } from "@/features/pika/client/session"
import type { Saying } from "@/features/pika/client/speak"
import type { Job } from "@/features/pika/services"
import type { PikaSettings } from "@/features/pika/settings"
import { withoutCites } from "../lib/cite"
import type { Aim, AnswerLine, Message, Source } from "../types"

export type Line = {
  id: number
  who: "you" | "pika"
  text: string
  /** The AI that answered. */
  by?: string
  sources?: Source[]
  /** What the AI had to go on: all of the text, a selection from all over it, or what fits the question. */
  from?: "all" | "spread" | "search"
  /** Still being written. */
  writing?: boolean
  /** A quiet line about something that changed, like another service taking over. */
  note?: boolean
  /** There was no AI to answer, and why. The passages are the answer. */
  found?: "none" | "resting"
}

export type TalkState = {
  phase: Phase
  lines: Line[]
  /** The words as they are being said. */
  heard: string
  /** The answer that is being read out. */
  reading: number | null
}

export type TalkEnv = {
  settings: PikaSettings
  /** The services that can do a job right now, in the person's order. */
  links: (job: Job) => Link[]
  ask: (
    question: { question: string; aim: Aim | null; aloud: boolean },
    signal: AbortSignal
  ) => AsyncIterable<AnswerLine>
  speak: (
    text: string,
    walk: {
      links: Link[]
      language: string
      speed: number
      onFail: (link: Link, failure: Failure, next: Link | null) => void
    }
  ) => Saying
  listen: (
    walk: {
      links: Link[]
      language: string
      onFail: (link: Link, failure: Failure, next: Link | null) => void
    },
    watch: {
      onWords: (words: string) => void
      onPhase: (phase: "opening" | "listening" | "hearing") => void
    }
  ) => Listening
  onFail: (job: Job, link: Link, failure: Failure) => void
  /** Music is turned down while the microphone is on or Pika speaks. */
  hush: (on: boolean) => void
  /** Browsers only allow sound that starts from a click or a key. */
  unlock: () => void
  /** Pika has one voice: a conversation in its panel ends when this one goes on. */
  alone: () => void
  /** Takes out of an answer what is only there to be pressed, before it is read aloud. */
  plain?: (text: string) => string
}

/** An answer as it should be read out: without its marks and the lines of a table, and with "page 3" for "p. 3". */
export const forEars = (text: string) =>
  withoutCites(text)
    .replace(/^[ \t]*\|[ \t:|-]+\|[ \t]*$/gm, "")
    .replace(/^[ \t]*\|(.*)\|[ \t]*$/gm, (_, row: string) =>
      row
        .split("|")
        .map((cell) => cell.trim())
        .filter(Boolean)
        .join(", ")
        .concat(".")
    )
    .replace(/\bp\. ?(?=\d)/gi, "page ")
    .replace(/\bpp\. ?(?=\d)/gi, "pages ")

export const START: TalkState = {
  phase: "idle",
  lines: [],
  heard: "",
  reading: null,
}

export function createTalk(env: TalkEnv) {
  let about: Pick<TalkEnv, "ask" | "plain"> = env
  let state = START
  const listeners = new Set<() => void>()
  let asking: AbortController | null = null
  let saying: Saying | null = null
  let listening: Listening | null = null
  /** Goes up with every request. Work for an older one stops as soon as it notices. */
  let current = 0
  /** Lines from the server count up from 1. */
  let lastId = 0

  function set(patch: Partial<TalkState>) {
    state = { ...state, ...patch }
    env.hush(state.phase !== "idle" && state.phase !== "thinking")
    listeners.forEach((listener) => listener())
  }
  function add(line: Omit<Line, "id">): number {
    const id = --lastId
    set({ lines: [...state.lines, { ...line, id }] })
    return id
  }
  const change = (id: number, patch: Partial<Line>) =>
    set({
      lines: state.lines.map((line) =>
        line.id === id ? { ...line, ...patch } : line
      ),
    })
  const drop = (id: number) =>
    set({ lines: state.lines.filter((line) => line.id !== id) })
  const note = (text: string) => add({ who: "pika", text, note: true })
  const stale = (mine: number) => mine !== current

  /** Stops whatever is going on, for a new request. What was written so far stays. */
  function begin() {
    asking?.abort()
    saying?.stop()
    listening?.cancel()
    asking = saying = listening = null
    if (state.lines.some(({ writing }) => writing))
      set({
        lines: state.lines.flatMap((line) =>
          !line.writing
            ? [line]
            : line.text
              ? [{ ...line, writing: false }]
              : []
        ),
      })
    return ++current
  }

  function stop() {
    begin()
    set({ phase: "idle", heard: "", reading: null })
  }

  const failing =
    (job: Job) => (link: Link, failure: Failure, next: Link | null) => {
      env.onFail(job, link, failure)
      const to = next?.service.name ?? null
      note(
        failure.reason === "quota" || failure.reason === "busy"
          ? switchedText(link.service.name, failure.reason, to)
          : `${failure.message}${to ? ` I switched to ${to}.` : ""}`
      )
    }

  async function sayAloud(id: number, text: string, mine: number) {
    const { language, speed } = env.settings
    set({ phase: "speaking", reading: id })
    saying = env.speak(forEars(about.plain?.(text) ?? text), {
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

  /** Asks something. `spoken`: it was said, so the answer is too. */
  async function ask(
    question: string,
    { aim = null, spoken = false }: { aim?: Aim | null; spoken?: boolean } = {}
  ): Promise<void> {
    const words = question.trim()
    if (!words) return
    if (!spoken) env.unlock()
    env.alone()
    const mine = begin()
    const { replies, handsFree } = env.settings
    const aloud =
      (replies === "always" || (replies === "voice" && spoken)) &&
      env.links("speak").length > 0
    set({ phase: "thinking", heard: "", reading: null })
    add({ who: "you", text: words })
    const id = add({ who: "pika", text: "", writing: true })
    const stopping = new AbortController()
    asking = stopping
    let text = ""
    let ended = false
    try {
      for await (const line of about.ask(
        { question: words, aim, aloud },
        stopping.signal
      )) {
        if (stale(mine)) return
        switch (line.kind) {
          case "start":
            text = ""
            change(id, {
              text,
              by: line.by,
              from: line.from,
              sources: line.sources,
            })
            break
          case "text":
            text += line.text
            change(id, { text })
            break
          case "switched": {
            // Above the answer, which starts again.
            const at = state.lines.findIndex((item) => item.id === id)
            const told: Line = {
              id: --lastId,
              who: "pika",
              text: line.note,
              note: true,
            }
            set({
              lines: [
                ...state.lines.slice(0, at),
                told,
                ...state.lines.slice(at),
              ],
            })
            break
          }
          case "found":
            change(id, { found: line.why, sources: line.sources })
            break
          case "done":
            ended = true
            text = line.text
            change(id, { text, sources: line.sources, writing: false })
            if (!line.saved && text)
              note(
                "This answer couldn't be kept in your database, so it is only here until you leave."
              )
            break
          case "failed":
            ended = true
            drop(id)
            note(line.message)
        }
      }
      if (stale(mine)) return
      if (!ended) {
        if (text) change(id, { writing: false })
        else drop(id)
        note("The connection was lost before the answer was complete.")
      }
    } catch (error) {
      if (stale(mine)) return
      if (text) change(id, { writing: false })
      else drop(id)
      note(
        error instanceof Error && error.name !== "TypeError"
          ? error.message
          : "I can't reach the server. Check your connection, and ask again."
      )
    }
    asking = null
    if (aloud && ended && text) {
      if (!(await sayAloud(id, text, mine))) return
      // It asked something back, or the person wants to keep talking: no need to press the button again.
      if (spoken && (handsFree || /\?\s*$/.test(withoutCites(text))))
        return hear(true)
      return
    }
    set({ phase: "idle" })
  }

  /** Listens for one question. `again`: by itself after an answer, where silence means that there is nothing more. */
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
    try {
      const words = await hearing.words
      if (stale(mine)) return
      listening = null
      if (words) return await ask(words, { spoken: true })
      set({ phase: "idle", heard: "" })
      if (!again) note("I didn't hear anything. Is the right microphone on?")
    } catch (error) {
      if (stale(mine)) return
      listening = null
      set({ phase: "idle", heard: "" })
      note(failureOf(error).message)
    }
  }

  return {
    state: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    ask,
    stop,
    /** What the next question is about, when that changes on the way. */
    turnTo(next: typeof about) {
      about = next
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
      const line = state.lines.find((item) => item.id === id)
      if (!line?.text) return
      env.unlock()
      env.alone()
      const mine = begin()
      await sayAloud(id, line.text, mine)
    },
    /** What was said before, from the person's database. Whatever is on the screen already stays below it. */
    load(messages: Message[]) {
      const known = new Set(messages.map(({ id }) => id))
      set({
        lines: [
          ...messages.map(
            (message): Line => ({
              ...message,
              ...(message.who === "pika" && !message.by
                ? { found: "none" as const }
                : {}),
            })
          ),
          ...state.lines.filter(({ id }) => !known.has(id) && id < 0),
        ],
      })
    },
    clear() {
      stop()
      set({ lines: [] })
    },
  }
}

export type Talk = ReturnType<typeof createTalk>
