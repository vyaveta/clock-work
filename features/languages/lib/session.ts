/**
 * The order of a study session. A due word is asked once, and again a little later if it was forgotten. A new word is
 * shown first, then asked both ways round, with other words in between.
 */
import type { Answer, Card } from "../types"

export type Step = {
  /** The word it is about. */
  text: string
  /** Shows a new word; or asks for its meaning; or gives the meaning and asks for the word. */
  kind: "meet" | "meaning" | "word"
  /** It was answered in this session already, so what happens now isn't kept. */
  kept: boolean
}

export type Session = {
  steps: Step[]
  /** Words that are finished, and how many there were. */
  done: number
  total: number
  /** Words that were forgotten, for the end. */
  missed: string[]
}

/** How many other cards come before a word is asked again. */
const GAP = { met: 2, turned: 4, missed: 3 }
/** A new word after this many that are due. */
const EVERY = 3

/** The longer a word is known, the more it takes: first to recognise it, then to come up with it. */
const wayOf = ({ review }: Card): Step["kind"] =>
  (review?.stage ?? 0) >= 2 ? "word" : "meaning"

export function startSession(due: Card[], fresh: Card[]): Session {
  const meet = fresh.map(
    ({ word }): Step => ({ text: word.text, kind: "meet", kept: false })
  )
  const steps: Step[] = []
  for (const [index, card] of due.entries()) {
    steps.push({ text: card.word.text, kind: wayOf(card), kept: false })
    if ((index + 1) % EVERY === 0 && meet.length) steps.push(meet.shift()!)
  }
  return {
    steps: [...steps, ...meet],
    done: 0,
    total: due.length + fresh.length,
    missed: [],
  }
}

/** The session after the first step was answered, and what to keep for its word. */
export function step(
  session: Session,
  answer: Answer,
  isNew: (text: string) => boolean
): { session: Session; keep: Answer | null } {
  const [now, ...rest] = session.steps
  if (!now) return { session, keep: null }
  const later = (gap: number, next: Partial<Step>) => {
    const steps = [...rest]
    steps.splice(Math.min(gap, steps.length), 0, { ...now, ...next })
    return { ...session, steps }
  }
  const finished = { ...session, steps: rest, done: session.done + 1 }

  if (answer === "already") return { session: finished, keep: "already" }
  if (now.kind === "meet")
    return { session: later(GAP.met, { kind: "meaning" }), keep: null }

  if (answer === "missed") {
    const missed = session.missed.includes(now.text)
      ? session.missed
      : [...session.missed, now.text]
    return {
      // A new word has nothing to lose yet, so it is only asked again.
      session: { ...later(GAP.missed, { kept: true }), missed },
      keep: now.kept || isNew(now.text) ? null : "missed",
    }
  }
  if (!isNew(now.text))
    return { session: finished, keep: now.kept ? null : "knew" }
  return now.kind === "meaning"
    ? { session: later(GAP.turned, { kind: "word" }), keep: null }
    : { session: finished, keep: "knew" }
}
