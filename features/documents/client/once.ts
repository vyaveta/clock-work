/** One question about someone's files, asked in passing: in Pika's panel, away from the page with the conversation. */
import { placeIn, withPlaces } from "../lib/cite"
import { excerptText, fitting } from "../lib/excerpt"
import type { AnswerLine, Source } from "../types"
import { askFiles, type Ask } from "./api"
import { forEars } from "./talk"

export type Once = {
  /** The answer as it is shown, with the page behind each thing in words. */
  text: string
  /** The answer as it is said. */
  heard: string
  /** The AI that answered. */
  by?: string
  /** No AI could answer, and why. What fits best in the files has to do, with where it is. */
  found?: {
    why: "none" | "resting"
    best: { text: string; source: Source } | null
  }
}

/** As much of a passage as is still short enough to listen to. */
const QUOTE = 320

/**
 * Asks, and waits for all of the answer. It is made to be read aloud, so it is short. `files`: the names of those it
 * is about.
 */
export async function askOnce(
  question: Omit<Ask, "aloud">,
  { signal, files }: { signal: AbortSignal; files: string[] },
  ask: (
    question: Ask,
    signal: AbortSignal
  ) => AsyncIterable<AnswerLine> = askFiles
): Promise<Once> {
  let by: string | undefined
  let why: "none" | "resting" | null = null
  for await (const line of ask({ ...question, aloud: true }, signal)) {
    if (line.kind === "failed") throw new Error(line.message)
    if (line.kind === "start") by = line.by
    if (line.kind === "found") why = line.why
    if (line.kind !== "done") continue
    const { text, sources } = line
    if (why) {
      const [source] = sources
      const best = source?.text
        ? {
            source,
            text: excerptText(
              fitting(source.text, question.question, QUOTE)
            ).replace(/\n\s*\n/g, "\n"),
          }
        : null
      return { text, heard: text, found: { why, best } }
    }
    return {
      text: withPlaces(text, (n) => {
        const source = sources.find((item) => item.n === n)
        return source && placeIn(source, files)
      }),
      heard: forEars(text),
      by,
    }
  }
  throw new Error("The connection was lost before the answer was complete.")
}
