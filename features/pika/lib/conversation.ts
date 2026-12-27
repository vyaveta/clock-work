/** One exchange: what to do with a sentence, given what Pika asked before it. */
import { readChoice, readYesNo } from "./answers"
import type { Step } from "./commands"
import type { Option, Scene, Understanding, Wanted } from "./meaning"
import { CLEAR } from "./names"
import { readWords, textOf } from "./text"
import { fill, understand } from "./understand"
import { correct, VERBS } from "./words"

/** Something Pika asked and is waiting to hear about. */
export type Waiting =
  | { for: "detail"; question: string; wanted: Wanted }
  | {
      for: "choice"
      question: string
      options: Option[]
      /** They are shown as cards already, so they need no buttons. */
      shown?: boolean
      /** What goes on after the one they pick. It isn't part of what they agree to by that. */
      after?: Step[]
      /** What a no does: a menu that was opened to pick from is closed again. */
      instead?: Step[]
    }
  | {
      for: "yes"
      question: string
      steps: Step[]
      /** Only the first step was asked about, and nothing else may have come in its place by now. */
      once?: boolean
      /** What a no does, where that is more than leaving it. */
      instead?: Step[]
      /** The app's own words for the answers: "Send it" and "Not yet". */
      words?: { yes: string; no: string }
    }

export type Turn =
  /**
   * `agreed`: the person has said yes, or picked it from a list, so it isn't asked about again. With a question, the
   * yes was to that one only. `after`: what follows, which they haven't agreed to yet. `lead`: they said no, and
   * these are what a no does.
   */
  | {
      kind: "do"
      steps: Step[]
      agreed?: true | string
      after?: Step[]
      lead?: string
    }
  | { kind: "wait"; waiting: Waiting; first?: Step[] }
  | { kind: "say"; text: string }
  | { kind: "stop"; bye?: boolean }
  /** For an AI, if there is one. Without one: the guess, or the question again. */
  | { kind: "unsure"; guess?: Turn; again?: Waiting }

function turnFrom(meant: Understanding): Turn {
  if (meant.kind === "stop") return meant
  if (meant.kind === "unknown") return { kind: "unsure" }
  const turn: Turn =
    meant.kind === "do"
      ? { kind: "do", steps: meant.steps }
      : meant.kind === "say"
        ? { kind: "say", text: meant.text }
        : {
            kind: "wait",
            first: meant.first,
            waiting:
              meant.kind === "ask"
                ? {
                    for: "detail",
                    question: meant.question,
                    wanted: meant.wanted,
                  }
                : {
                    for: "choice",
                    question: meant.question,
                    options: meant.options,
                  },
          }
  return meant.sure < CLEAR ? { kind: "unsure", guess: turn } : turn
}

const verbs = new Set(VERBS.split(" "))

/** Whether it is clearly a new request, and not an answer: "open credentials" to "What do you want to learn?". */
function movesOn(sentence: string, scene: Scene) {
  const [first] = correct(sentence)
  if (!first || !verbs.has(first.text) || /^(learn|study)$/.test(first.text))
    return false
  const meant = understand(sentence, scene)
  return meant.kind === "do" && meant.sure >= CLEAR
}

const LEFT = "Okay, I won't."
const DROPPED = "Okay, never mind."

/** Whether it is what one of the two buttons says. */
function readButton(
  { yes, no }: { yes: string; no: string },
  sentence: string
): boolean | null {
  const plain = (text: string) => textOf(readWords(text))
  const said = plain(sentence)
  return said === plain(yes) ? true : said === plain(no) ? false : null
}

function answer(waiting: Waiting, sentence: string, scene: Scene): Turn | null {
  const button =
    waiting.for === "yes" && waiting.words
      ? readButton(waiting.words, sentence)
      : null
  const yes = button ?? readYesNo(sentence)
  if (waiting.for === "yes") {
    const { question, steps, once, instead } = waiting
    if (yes === null) return null
    if (yes) return { kind: "do", steps, agreed: once ? question : true }
    return instead
      ? { kind: "do", steps: instead, agreed: true, lead: LEFT }
      : { kind: "say", text: LEFT }
  }
  if (yes === false) {
    const instead = waiting.for === "choice" ? waiting.instead : undefined
    return instead
      ? { kind: "do", steps: instead, agreed: true, lead: DROPPED }
      : { kind: "say", text: DROPPED }
  }
  if (waiting.for === "choice") {
    const option = readChoice(sentence, waiting.options)
    if (!option) return null
    const { after } = waiting
    const { steps } = option
    return { kind: "do", steps, agreed: true, ...(after ? { after } : {}) }
  }
  return movesOn(sentence, scene)
    ? null
    : turnFrom(fill(waiting.wanted, sentence, scene))
}

/** What to do with what was just said. */
export function respond(
  sentence: string,
  scene: Scene,
  waiting: Waiting | null
): Turn {
  const answered = waiting && answer(waiting, sentence, scene)
  if (answered) return answered
  const turn = turnFrom(understand(sentence, scene))
  return turn.kind === "unsure" && waiting && !turn.guess
    ? { ...turn, again: waiting }
    : turn
}
