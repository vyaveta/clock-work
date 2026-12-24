/**
 * One study session: which card is up, what was answered, and saving that while the next card is already there. It knows
 * nothing of React, so it can be tested with stand-ins for the server and the clock.
 */
import { answered } from "../lib/cards"
import { type Session, startSession, step } from "../lib/session"
import type { Answer, Card, Extras, StudyCard, StudySet } from "../types"
import { createClock } from "./clock"

export type StudyEnv = {
  today: string
  grade: (text: string, answer: Answer, minutes: number) => Promise<unknown>
  addTime: (minutes: number) => Promise<unknown>
  extras: (
    words: string[],
    only: "sentences" | "recordings"
  ) => Promise<Record<string, Extras>>
  /** The session is over, and all of it is saved. */
  done: () => void
  /** Whether a failed request is worth another try. */
  again: (error: unknown) => boolean
  now: () => number
  wait: (ms: number) => Promise<void>
}

export type StudyState = {
  session: Session
  cards: ReadonlyMap<string, StudyCard>
  /** The answer is on the table. */
  shown: boolean
  /** Answers that couldn't be saved yet. */
  unsaved: number
}

/** Before an answer is sent again, in milliseconds. */
const PAUSES = [1500, 5000]
/** Cards that get their examples ahead, and how many at once. */
const AHEAD = 6
const AT_ONCE = 3
/** Recordings that are looked up at once. */
const MOST = 50

export function createStudy({ due, fresh }: StudySet, env: StudyEnv) {
  let state: StudyState = {
    session: startSession(due, fresh),
    cards: new Map([...due, ...fresh].map((card) => [card.word.text, card])),
    shown: false,
    unsaved: 0,
  }
  const listeners = new Set<() => void>()
  const clock = createClock(env.now)
  const waiting: { text: string; answer: Answer; minutes: number }[] = []
  let sending = false
  let asking = false
  const asked = new Set<string>()

  function set(patch: Partial<StudyState>) {
    state = { ...state, ...patch }
    listeners.forEach((listener) => listener())
  }
  const change = (texts: Record<string, Partial<StudyCard>>) => {
    const cards = new Map(state.cards)
    for (const [text, patch] of Object.entries(texts)) {
      const card = cards.get(text)
      if (card) cards.set(text, { ...card, ...patch })
    }
    set({ cards })
  }

  /** Sends the answers one after another. One that can't be saved waits for the next try, with those behind it. */
  async function send() {
    if (sending) return
    sending = true
    let tries = 0
    while (waiting.length) {
      const [{ text, answer, minutes: time }] = waiting
      try {
        await env.grade(text, answer, time)
      } catch (error) {
        if (env.again(error)) {
          const pause = PAUSES[tries++]
          if (pause === undefined) break
          await env.wait(pause)
          continue
        }
        // The word is gone, so there is nothing left to save it to.
      }
      tries = 0
      waiting.shift()
    }
    sending = false
    if (state.unsaved !== waiting.length) set({ unsaved: waiting.length })
    if (!waiting.length && !state.session.steps.length) env.done()
  }

  /** Has the examples for the next cards looked up, a few at a time. */
  async function lookAhead() {
    if (asking) return
    asking = true
    for (;;) {
      const next = [
        ...new Set(state.session.steps.slice(0, AHEAD).map(({ text }) => text)),
      ]
        .filter(
          (text) =>
            state.cards.get(text)!.sentences === undefined && !asked.has(text)
        )
        .slice(0, AT_ONCE)
      if (!next.length) break
      next.forEach((text) => asked.add(text))
      try {
        change(await env.extras(next, "sentences"))
      } catch {
        // The card does without.
      }
    }
    asking = false
  }

  /** Has all recordings looked up. That takes a moment, while examples take a while. */
  async function findRecordings() {
    const words = [...state.cards.values()]
      .filter(({ recording }) => recording === undefined)
      .map(({ word }) => word.text)
    if (!words.length) return
    try {
      change(await env.extras(words.slice(0, MOST), "recordings"))
    } catch {
      // The device has a voice, too.
    }
  }
  void findRecordings()
  void lookAhead()

  const current = () => {
    const [now] = state.session.steps
    return now ? { step: now, card: state.cards.get(now.text)! } : null
  }

  return {
    state: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    current,
    show: () => set({ shown: true }),
    answer(answer: Answer) {
      const now = current()
      if (!now) return
      const { session, keep } = step(
        state.session,
        answer,
        (text) => !state.cards.get(text)!.review
      )
      const { text } = now.step
      if (keep) {
        const after: Card = answered(now.card, keep, env.today)
        change({ [text]: { ...after } })
        waiting.push({ text, answer: keep, minutes: clock.take() })
        void send()
      }
      set({ session, shown: false })
      void lookAhead()
    },
    /** Tries again to save what couldn't be saved. */
    retry: () => void send(),
    /** The person is finished, or leaves. What is left of their time is saved. */
    end() {
      void send()
      const rest = clock.take(Math.round)
      if (rest) env.addTime(rest).catch(() => {})
    },
  }
}

export type Study = ReturnType<typeof createStudy>
