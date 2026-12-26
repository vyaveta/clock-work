/** What was said about a codebase, on its way between the page and what is kept. Pure. */
import type { Line } from "@/features/documents/client/talk"
import type { Message } from "@/features/documents/types"
import type { TalkMessage } from "../types"

export const messagesOf = (talk: TalkMessage[]): Message[] =>
  talk.map(({ id, who, content, by }) => ({
    id,
    who,
    text: content,
    ...(by ? { by } : {}),
  }))

/**
 * The talk as it is in the database by now, so that coming back to the page doesn't have to ask for it. A question
 * whose answer never came isn't in there. Null: nothing was said since the page was opened.
 */
export function talkFrom(lines: Line[]): TalkMessage[] | null {
  // Lines from the database count up from 1. New ones count down.
  if (!lines.some(({ id, note }) => id < 0 && !note)) return null
  const kept: Omit<TalkMessage, "id">[] = []
  let asked: string | null = null
  for (const { who, text, note, writing, by } of lines) {
    if (note) continue
    if (who === "you") asked = text
    else if (asked !== null && text && !writing) {
      kept.push(
        { who: "you", content: asked, by: null },
        { who, content: text, by: by ?? null }
      )
      asked = null
    }
  }
  return kept.map((message, index) => ({ id: index + 1, ...message }))
}
