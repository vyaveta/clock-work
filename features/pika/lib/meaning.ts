/** What a sentence can turn out to mean, and short ways of saying so. */
import type { Step } from "./commands"
import { describeStep } from "./describe"
import type { Screen } from "./screen"

/** What is on screen, for "this workflow" and "after the delay". */
export type Scene = {
  /** The page, as a path. */
  path: string
  /** The steps of the workflow that is open, in the order they were added. Null when none is. */
  canvas: { id: string; type: string }[] | null
  isAdmin: boolean
  /** yyyy-mm-dd */
  today: string
  /** What is on the page now. Without it: the page isn't open yet, as in "open settings and turn on the minimap". */
  screen?: () => Screen
  /** A website is open in the live browser, and `screen` is what is on that. */
  site?: boolean
  /** What Pika found in shops and has just shown, in that order. */
  found?: { number: number; price: string }[] | null
  /** Something on the page was used right before, so a window can be open by now. */
  used?: boolean
}

export type Option = { label: string; steps: Step[] }

/** A detail that is still missing: the answer goes into this field of this command. */
export type Wanted = {
  do: Step["do"]
  field: string
  with: Record<string, unknown>
}

export type Understanding =
  | { kind: "do"; steps: Step[]; sure: number }
  | {
      kind: "ask"
      question: string
      wanted: Wanted
      /** Steps that were clear and can be done before asking. */
      first?: Step[]
      sure: number
    }
  | {
      kind: "choose"
      question: string
      options: Option[]
      first?: Step[]
      sure: number
    }
  | { kind: "say"; text: string; sure: number }
  /** "stop", "never mind"; `bye` when the conversation is over. */
  | { kind: "stop"; bye?: boolean }
  | { kind: "unknown" }

/** Sure of the phrasing and of every name in it. */
export const SURE = 0.95
/** A guess: an AI does better if there is one. */
export const GUESS = 0.6

export const act = (step: Step, sure = SURE): Understanding => ({
  kind: "do",
  steps: [step],
  sure,
})
export const say = (text: string, sure = SURE): Understanding => ({
  kind: "say",
  text,
  sure,
})
export const ask = (
  question: string,
  wanted: Wanted,
  sure = SURE
): Understanding => ({
  kind: "ask",
  question,
  wanted,
  sure,
})

/** One button for each of these steps. */
export const choose = (
  question: string,
  steps: Step[],
  sure = SURE
): Understanding => ({
  kind: "choose",
  question,
  options: steps.map((step) => ({ label: describeStep(step), steps: [step] })),
  sure,
})
