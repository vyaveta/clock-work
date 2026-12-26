/** Calls to the routes behind the files. */
import { learningPost } from "@/features/learning/components/api"
import type { Section } from "../lib/document"
import type { Passage } from "../lib/passages"
import type {
  Aim,
  AnswerLine,
  EmbedProgress,
  FileSummary,
  LearningFile,
  Message,
} from "../types"

export type NewFile = Pick<
  LearningFile,
  | "name"
  | "kind"
  | "pages"
  | "guessed"
  | "empty"
  | "size"
  | "characters"
  | "passages"
> & { sections: Section[]; credentialId: string | null }

export const startFile = (file: NewFile) =>
  learningPost<{ file: LearningFile }>("files", { action: "start", ...file })

export const sendPassages = (id: string, passages: Passage[]) =>
  learningPost<{ file: FileSummary }>("files", {
    action: "passages",
    id,
    passages,
  })

export const embedMore = (id: string) =>
  learningPost<EmbedProgress>("files", { action: "embed", id })

export const openConversation = (id: string) =>
  learningPost<{ messages: Message[] }>("files", { action: "open", id })

export const clearConversation = (id: string) =>
  learningPost("files", { action: "clear", id })

/** What the files say about a question, for an AI that answers by itself. */
export const findInFiles = (id: string, question: string) =>
  learningPost<{ text: string }>("files", { action: "find", id, question })

export const removeFile = (id: string, anyway = false) =>
  learningPost("files", { action: "remove", id, anyway })

export type Ask = {
  /** A file's id, or "all". */
  file: string
  question: string
  aim: Aim | null
  aloud: boolean
}

/** What a route says, a line of JSON at a time. */
export async function* linesOf<Line>(response: Response): AsyncGenerator<Line> {
  if (!response.body) return
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let rest = ""
  for (;;) {
    const { done, value = "" } = await reader.read()
    const lines = (rest + value).split("\n")
    rest = done ? "" : lines.pop()!
    for (const line of lines) if (line.trim()) yield JSON.parse(line)
    if (done) return
  }
}

/** Asks about a file, and gives each line of the answer as it comes. */
export async function* askFiles(
  ask: Ask,
  signal: AbortSignal
): AsyncGenerator<AnswerLine> {
  const response = await fetch("/api/campaign/learning/files/ask", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(ask),
    signal,
  })
  if (!response.ok) {
    const problem = await response.json().catch(() => null)
    throw new Error(problem?.error ?? "Something went wrong. Try again.")
  }
  yield* linesOf<AnswerLine>(response)
}
