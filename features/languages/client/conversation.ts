/** One conversation with Pika: what was said, what is waited for, and what went wrong. It knows nothing of React. */
import { REMEMBERED } from "../lib/scenes"
import type { Phrase, TalkReply, TalkTurn } from "../types"
import { createClock } from "./clock"

export type PikaLine = { id: number; who: "pika" } & Pick<
  TalkReply,
  "say" | "ideas" | "reached" | "note"
>
export type OwnLine = {
  id: number
  who: "you"
  text: string
  /** With its readings, once Pika answered. */
  heard: Phrase | null
} & Pick<TalkReply, "judged" | "correction">
export type Line = PikaLine | OwnLine

export type ConversationState = {
  lines: Line[]
  /** Pika is about to say something. */
  waiting: boolean
  /** Why Pika said nothing. */
  trouble: string
}

export type ConversationEnv = {
  ask: (turns: TalkTurn[], signal: AbortSignal) => Promise<TalkReply>
  addTime: (minutes: number) => Promise<unknown>
  now: () => number
}

/** Finding words in another language takes a while. */
const THINKING = 120_000

export const START: ConversationState = {
  lines: [],
  waiting: false,
  trouble: "",
}

const turnsOf = (lines: Line[]): TalkTurn[] =>
  lines
    .slice(-REMEMBERED)
    .map((line) =>
      line.who === "you"
        ? { who: "you", text: line.text }
        : { who: "pika", text: line.say.text }
    )

export function createConversation(env: ConversationEnv) {
  let state = START
  const listeners = new Set<() => void>()
  const clock = createClock(env.now, THINKING)
  let asking: AbortController | null = null
  let made = 0

  function set(patch: Partial<ConversationState>) {
    state = { ...state, ...patch }
    listeners.forEach((listener) => listener())
  }
  function leaveOff() {
    asking?.abort()
    asking = null
  }

  /** Asks for Pika's next line. An answer that nobody waits for any more is dropped. */
  async function ask() {
    leaveOff()
    const mine = new AbortController()
    asking = mine
    clock.tick()
    set({ waiting: true, trouble: "" })
    try {
      const reply = await env.ask(turnsOf(state.lines), mine.signal)
      if (asking !== mine) return
      asking = null
      const { say, heard, judged, correction, ideas, reached, note } = reply
      const last = state.lines.length - 1
      set({
        waiting: false,
        lines: [
          ...state.lines.map((line, index) =>
            index === last && line.who === "you"
              ? { ...line, heard, judged, correction }
              : line
          ),
          { id: made++, who: "pika", say, ideas, reached, note },
        ],
      })
    } catch (error) {
      if (asking !== mine) return
      asking = null
      set({
        waiting: false,
        trouble:
          error instanceof Error
            ? error.message
            : "Something went wrong. Try again.",
      })
    }
    clock.tick()
  }

  function keep() {
    const minutes = clock.take(Math.round)
    if (minutes) env.addTime(minutes).catch(() => clock.back(minutes))
  }

  return {
    state: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    /** Has Pika say the first line. */
    begin() {
      if (!state.lines.length && !asking) void ask()
    },
    /** Says something to Pika. False while Pika is still thinking. */
    send(text: string) {
      const said = text.trim()
      if (!said || asking) return false
      set({
        lines: [
          ...state.lines,
          {
            id: made++,
            who: "you",
            text: said,
            heard: null,
            judged: false,
            correction: null,
          },
        ],
      })
      void ask()
      return true
    },
    retry() {
      if (!asking) void ask()
    },
    /** Undoes the last thing that was said to Pika, with the answer to it, and gives it back to say it better. */
    takeBack() {
      const at = state.lines.findLastIndex(({ who }) => who === "you")
      const line = state.lines[at]
      if (line?.who !== "you") return ""
      leaveOff()
      set({ lines: state.lines.slice(0, at), waiting: false, trouble: "" })
      return line.text
    },
    /** Keeps the time that was spent. */
    keep,
    /** The person leaves. */
    end() {
      leaveOff()
      if (state.waiting) set({ waiting: false })
      keep()
    },
  }
}

export type Conversation = ReturnType<typeof createConversation>
