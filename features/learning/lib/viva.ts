/** What was said in a one-on-one, for the browser and the server. */
import { VIVA } from "../options"
import type { VivaLine, VivaTurn } from "../types"

/** Each thing Pika said that was answered, with the answer. */
export function turnsOf(said: VivaLine[]): VivaTurn[] {
  const turns: VivaTurn[] = []
  let question = ""
  let last: VivaLine["who"] | null = null
  for (const { who, text } of said) {
    if (who === "pika") {
      question = last === "pika" ? `${question} ${text}` : text
    } else if (last === "you") {
      const turn = turns.at(-1)
      if (turn) turn.answer = `${turn.answer} ${text}`
    } else if (question) turns.push({ question, answer: text })
    last = who
  }
  return turns
}

/** Enough was answered to be marked. */
export const canMark = (said: VivaLine[]) =>
  turnsOf(said).length >= VIVA.minimum

/** As much of it as the server takes, without what turned out empty. */
export const trimmed = (said: VivaLine[]): VivaLine[] =>
  said
    .map(({ who, text }) => ({ who, text: text.trim().slice(0, VIVA.line) }))
    .filter(({ text }) => text)
    .slice(-VIVA.lines)
