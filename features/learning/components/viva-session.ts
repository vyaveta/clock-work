/**
 * One call with Pika: the exam, what was said in it, and the report. With Gemini Live it is one conversation, which
 * Pika leads by itself. Without, Pika asks, listens and asks on, one thing after another, which the person sees and
 * hears as the same call. It is kept outside the topic's panel, so closing that only puts the call on hold. It knows
 * nothing of React.
 */
import type { LiveCall, LiveWatch } from "@/features/pika/client/live"
import type { Listening } from "@/features/pika/client/listen"
import type { Phase } from "@/features/pika/client/session"
import type { Failure, Link } from "@/features/pika/lib/chain"
import { canMark, trimmed, turnsOf } from "../lib/viva"
import { VIVA } from "../options"
import type { VivaLine, VivaQuestion, VivaReport } from "../types"

export type VivaState = {
  stage: "lobby" | "call" | "held" | "marking" | "report"
  phase: Phase
  /** It is a live conversation, which can be interrupted. */
  live: boolean
  /** They chose to go on without the live voice. */
  plain: boolean
  said: VivaLine[]
  /** The words as they are being said. */
  heard: string
  muted: boolean
  /** What stands in the way, or why the call is on hold. */
  trouble: string
  /** The exam is over, so all that is left is the report. */
  over: boolean
  /** When the call would have started had it never been on hold. Null while it isn't going on. */
  from: number | null
  /** How long it went on before it was put on hold. */
  spent: number
  report: VivaReport | null
}

export type VivaEnv = {
  /** The live service, or why it can't be used now. Null when it isn't turned on. */
  live: () => Link | string | null
  callLive: (link: Link, said: VivaLine[], watch: LiveWatch) => LiveCall
  onLiveFail: (link: Link, failure: Failure) => void
  /** Picks the voice for a call that isn't live. */
  ready: () => Promise<void>
  /** Resolves when it was said or stopped. */
  speak: (text: string) => Promise<void>
  quiet: () => void
  listen: (watch: {
    onWords: (words: string) => void
    onPhase: (phase: "opening" | "listening" | "hearing") => void
  }) => Listening
  ask: (said: VivaLine[]) => Promise<VivaQuestion>
  mark: (said: VivaLine[]) => Promise<VivaReport>
  /** Music is turned down during the call. */
  hush: (on: boolean) => void
}

export const START: VivaState = {
  stage: "lobby",
  phase: "idle",
  live: false,
  plain: false,
  said: [],
  heard: "",
  muted: false,
  trouble: "",
  over: false,
  from: null,
  spent: 0,
  report: null,
}

/** How long Pika gets to say goodbye before the call ends anyway. */
const GOODBYE_MS = 10_000
/** Silence this often in a row turns the microphone off. */
const MOST_SILENCES = 2

const textOf = (error: unknown) =>
  error instanceof Error && error.message
    ? error.message
    : "Something went wrong. Try again."

export function createViva(env: VivaEnv) {
  let state = START
  const listeners = new Set<() => void>()
  /** Goes up whenever a call starts, stops or is put on hold. What belongs to an older one is dropped. */
  let current = 0
  let call: LiveCall | null = null
  let listening: Listening | null = null
  /** Pika waits for an answer, spoken or typed, in a call that isn't live. */
  let answer: ((words: string) => void) | null = null
  /** Typed while Pika was still speaking. */
  let early = ""

  function set(patch: Partial<VivaState>) {
    state = { ...state, ...patch }
    listeners.forEach((listener) => listener())
  }
  const stale = (mine: number) => mine !== current
  const add = (who: VivaLine["who"], text: string) =>
    set({ said: [...state.said, { who, text }] })

  function deaf() {
    listening?.cancel()
    listening = null
  }

  /** Ends whatever is going on in the call. What was said stays. */
  function hangUp() {
    current++
    call?.end()
    call = null
    answer = null
    early = ""
    deaf()
    env.quiet()
    env.hush(false)
    const { from, spent } = state
    set({
      phase: "idle",
      heard: "",
      from: null,
      spent: from === null ? spent : Date.now() - from,
    })
  }

  function hold(trouble = "") {
    if (state.stage !== "call") return
    hangUp()
    set({ stage: "held", trouble })
  }

  async function finish() {
    hangUp()
    if (!canMark(state.said)) {
      set({
        ...START,
        trouble: `That was too short to score. Answer at least ${VIVA.minimum} questions.`,
      })
      return
    }
    const mine = current
    set({ stage: "marking", over: true, trouble: "" })
    try {
      const report = await env.mark(trimmed(state.said))
      if (!stale(mine)) set({ ...START, stage: "report", report })
    } catch (error) {
      if (!stale(mine)) set({ stage: "held", trouble: textOf(error) })
    }
  }

  function connect(plain: boolean) {
    hangUp()
    const mine = current
    const live = plain ? null : env.live()
    set({
      stage: "call",
      phase: "connecting",
      live: live !== null,
      plain,
      trouble: "",
      muted: false,
      from: Date.now() - state.spent,
    })
    // Another voice than the one they picked is not something to find out by ear.
    if (typeof live === "string") return hold(live)
    env.hush(true)
    if (live) dial(live, mine)
    else void converse(mine)
  }

  /* With Gemini Live. */

  function dial(link: Link, mine: number) {
    /** The line each of them is in the middle of. */
    const open: Record<VivaLine["who"], number | null> = {
      you: null,
      pika: null,
    }
    const append = (who: VivaLine["who"], words: string, done: boolean) => {
      if (stale(mine)) return
      const at = open[who]
      if (words && at === null) {
        open[who] = state.said.length
        add(who, words)
      } else if (words)
        set({
          said: state.said.map((line, index) =>
            index === at ? { who, text: line.text + words } : line
          ),
        })
      if (done) open[who] = null
    }
    let leaving = false
    /** Pika has said its last words. They may still be heard. */
    let said = false
    const leave = () => {
      if (!stale(mine)) void finish()
    }

    call = env.callLive(link, trimmed(state.said), {
      onPhase(phase) {
        if (stale(mine)) return
        set({ phase })
        if (said && phase === "listening") leave()
      },
      onHeard: (words, done) => append("you", words, done),
      onSaid(words, done) {
        append("pika", words, done)
        if (stale(mine) || !leaving || !done) return
        said = true
        if (state.phase !== "speaking") leave()
      },
      async onCall(name) {
        if (name !== "finish_exam") return "There is no such command."
        if (!canMark(state.said))
          return `They have to answer at least ${VIVA.minimum} questions for a report. Tell them, and go on with the exam.`
        leaving = true
        setTimeout(leave, GOODBYE_MS)
        return "The exam is over. Thank them in one short sentence, and say that their report is being written."
      },
      onEnd(failure) {
        if (stale(mine)) return
        call = null
        if (leaving) return leave()
        if (failure) env.onLiveFail(link, failure)
        hold(failure?.message ?? "The call ended.")
      },
    })
  }

  /* Without: one thing after another. */

  /** Listens until something was said. Silence turns the microphone off, not the call. */
  async function hear(mine: number, done: (words: string) => void) {
    for (let silences = 0; silences < MOST_SILENCES; ) {
      if (stale(mine) || answer !== done || state.muted) return
      let trouble = ""
      let words = ""
      const hearing = env.listen({
        onWords: (heard) => {
          if (listening === hearing) set({ heard })
        },
        onPhase: (phase) => {
          if (listening === hearing) set({ phase })
        },
      })
      listening = hearing
      try {
        words = await hearing.words
      } catch (error) {
        trouble = textOf(error)
      }
      if (stale(mine) || answer !== done || listening !== hearing) return
      listening = null
      set({ heard: "" })
      if (words) return done(words)
      silences++
      if (trouble || silences === MOST_SILENCES)
        return set({
          phase: "idle",
          muted: true,
          trouble:
            trouble ||
            "I didn't hear you, so I turned your microphone off. Turn it on when you're ready to answer.",
        })
    }
  }

  async function converse(mine: number) {
    await env.ready()
    while (!stale(mine)) {
      if (state.said.at(-1)?.who !== "pika") {
        if (turnsOf(state.said).length >= VIVA.questions) return finish()
        set({ phase: "thinking" })
        try {
          const { reaction, question } = await env.ask(trimmed(state.said))
          if (stale(mine)) return
          add("pika", `${reaction} ${question}`.trim())
        } catch (error) {
          if (!stale(mine)) hold(textOf(error))
          return
        }
      }
      set({ phase: "speaking" })
      await env.speak(state.said.at(-1)!.text)
      if (stale(mine)) return
      // A voice that is done brings the music back.
      env.hush(true)
      const words =
        early ||
        (await new Promise<string>((resolve) => {
          answer = resolve
          set({ phase: "idle" })
          void hear(mine, resolve)
        }))
      if (stale(mine)) return
      answer = null
      early = ""
      deaf()
      add("you", words)
      set({ heard: "", trouble: "" })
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
    /** What it works with from now on. */
    turnTo(next: VivaEnv) {
      env = next
    },
    start() {
      hangUp()
      set(START)
      connect(false)
    },
    /** Goes on with a call that is on hold. `plain`: without the live voice. */
    resume(plain = state.plain) {
      if (state.stage === "held" && !state.over) connect(plain)
    },
    hold,
    /** Hangs up, and has it marked. */
    finish() {
      if (state.stage === "call" || state.stage === "held") void finish()
    },
    /** Says something by typing it. */
    say(text: string) {
      const words = text.trim().slice(0, VIVA.answer)
      // While Pika thinks, an answer would be to a question that isn't there yet.
      if (!words || state.stage !== "call") return false
      if (call) {
        if (state.phase === "connecting") return false
        add("you", words)
        call.say(words)
        return true
      }
      if (answer) answer(words)
      else if (state.phase === "speaking") {
        early = words
        env.quiet()
      } else return false
      return true
    },
    mute(muted: boolean) {
      if (state.stage !== "call") return
      set({ muted, trouble: "" })
      if (call) return call.mute(muted)
      if (muted) {
        deaf()
        set({ heard: "", ...(answer ? { phase: "idle" as const } : {}) })
      } else if (answer) void hear(current, answer)
    },
    /** Back to the start, without a report. */
    leave() {
      hangUp()
      set(START)
    },
  }
}

export type Viva = ReturnType<typeof createViva>

const kept = new Map<string, Viva>()

/** The one of a topic, as it was left. */
export function vivaOf(planId: string, topicId: string, env: VivaEnv): Viva {
  const key = `${planId}:${topicId}`
  const viva = kept.get(key) ?? createViva(env)
  kept.set(key, viva)
  return viva
}
