/** What was said before a question, as an AI gets it. Pure. */
import type { TalkMessage } from "../types"

/** Messages of the talk that an AI gets. */
export const TALK_BACK = 6

export type Turn = { role: "user" | "assistant"; content: string }

/** The end of the talk, as an AI gets it: it starts with the person, and they take turns. */
export function turnsOf(talk: TalkMessage[], room: number): Turn[] {
  const turns: Turn[] = []
  let left = room
  for (const { who, content } of talk.slice(-TALK_BACK).reverse()) {
    const text = content.length > 1200 ? `${content.slice(0, 1200)} …` : content
    left -= text.length
    if (left < 0) break
    if (text.trim())
      turns.unshift({
        role: who === "you" ? "user" : "assistant",
        content: text,
      })
  }
  while (turns[0]?.role === "assistant") turns.shift()
  return turns.filter((turn, index) => turn.role !== turns[index + 1]?.role)
}
