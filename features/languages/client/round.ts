/** One round of practice: where it is, how it went, and keeping that. It knows nothing of React. */
import type { Verdict } from "../lib/answers"
import type { Kind, Question } from "../lib/exercises"
import { createClock } from "./clock"

export type RoundEnv = {
  /** Words that went wrong come back tomorrow, and the time counts as study time. */
  save: (missed: string[], minutes: number) => Promise<unknown>
  now: () => number
}

export type RoundState = {
  questions: Question[]
  at: number
  /** What the answer to this question came to. Null until there is one. */
  verdict: Verdict | null
  right: number
  /** The questions that went wrong. */
  missed: Question[]
}

export function createRound(questions: Question[], env: RoundEnv) {
  let state: RoundState = {
    questions,
    at: 0,
    verdict: null,
    right: 0,
    missed: [],
  }
  const listeners = new Set<() => void>()
  const clock = createClock(env.now)
  let unsaved: string[] = []

  function set(patch: Partial<RoundState>) {
    state = { ...state, ...patch }
    listeners.forEach((listener) => listener())
  }

  /** Keeps what wasn't kept yet. */
  function save() {
    const minutes = clock.take(Math.round)
    if (!unsaved.length && !minutes) return
    const missed = unsaved
    unsaved = []
    env.save(missed, minutes).catch(() => {
      // It goes along with the next one, if there is one.
      unsaved = [...missed, ...unsaved]
      clock.back(minutes)
    })
  }

  return {
    state: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    answer(verdict: Verdict) {
      const question = state.questions[state.at]
      if (!question || state.verdict) return
      clock.tick()
      const { text } = question.card.word
      // Being misheard says little about how well a word is known.
      if (!verdict.right && question.kind !== "say" && !unsaved.includes(text))
        unsaved.push(text)
      set({
        verdict,
        right: state.right + (verdict.right ? 1 : 0),
        missed: verdict.right ? state.missed : [...state.missed, question],
      })
    },
    /** The answer was right after all: it says the same in other words, which nothing here can know. */
    accept() {
      const question = state.questions[state.at]
      if (!question || state.verdict?.right !== false) return
      const { text } = question.card.word
      const missed = state.missed.slice(0, -1)
      const before = missed.some(
        ({ card, kind }) => card.word.text === text && kind !== "say"
      )
      if (!before) unsaved = unsaved.filter((one) => one !== text)
      set({ verdict: { right: true }, right: state.right + 1, missed })
    },
    next() {
      set({ at: state.at + 1, verdict: null })
      if (state.at >= state.questions.length) save()
    },
    /** Leaves out this question and all others of these kinds: they can't listen or talk where they are. */
    without(kinds: Kind[]) {
      set({
        questions: state.questions.filter(
          ({ kind }, index) => index < state.at || !kinds.includes(kind)
        ),
        verdict: null,
      })
      if (state.at >= state.questions.length) save()
    },
    /** The person leaves. */
    end: save,
  }
}

export type Round = ReturnType<typeof createRound>
