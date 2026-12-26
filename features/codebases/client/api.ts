/** Calls to the routes behind the codebases, which work in the person's own database. */
import type { AnswerLine } from "@/features/documents/types"
import { linesOf } from "@/features/documents/client/api"
import type { Known } from "../lib/update"
import type {
  Code,
  Codebase,
  ExplainLine,
  Level,
  Listed,
  Note,
  SentFile,
} from "../types"

/** Something the person can be told as it is. */
export class CodebasesProblem extends Error {
  constructor(
    message: string,
    /** The status of the answer. 0: there was none. */
    readonly status: number
  ) {
    super(message)
    this.name = "CodebasesProblem"
  }
}

/** The database is not connected any more, so the page has to ask for it. */
export const isLost = (error: unknown) =>
  error instanceof CodebasesProblem && error.status === 424

const PATH = "/api/campaign/learning/codebases"

async function send(path: string, body: unknown, signal?: AbortSignal) {
  const response = await fetch(`${PATH}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  }).catch((error) => {
    if (signal?.aborted) throw error
    throw new CodebasesProblem(
      "I can't reach the server. Check your connection, and try again.",
      0
    )
  })
  if (response.ok) return response
  const problem = await response.json().catch(() => null)
  throw new CodebasesProblem(
    problem?.error ??
      (response.status === 504
        ? "That took too long. Try again."
        : "Something went wrong. Try again."),
    response.status
  )
}

async function post<T>(
  body: Record<string, unknown>,
  signal?: AbortSignal
): Promise<T> {
  const response = await send("", body, signal)
  const result = await response.json().catch(() => null)
  if (!result) throw new CodebasesProblem("Something went wrong. Try again.", 0)
  return result
}

export const listCodebases = () =>
  post<{ codebases: Listed[] }>({ action: "list" })

export const createCodebase = (name: string) =>
  post<{ id: string }>({ action: "create", name })

export const sendFiles = (id: string, files: SentFile[], signal: AbortSignal) =>
  post<{ kept: string[] }>({ action: "add", id, files }, signal)

/** What there is of each file already. */
export const listHashes = (id: string, signal?: AbortSignal) =>
  post<{ files: Known[] }>({ action: "hashes", id }, signal)

export const finishCodebase = (
  id: string,
  gone: string[],
  signal: AbortSignal
) => post<Codebase>({ action: "finish", id, gone }, signal)

export const openCodebase = (id: string) =>
  post<Codebase>({ action: "open", id })

export const renameCodebase = (id: string, name: string) =>
  post<{ name: string }>({ action: "rename", id, name })

export const removeCodebase = (id: string) => post({ action: "remove", id })

export const readCode = (id: string, path: string, line?: number) =>
  post<Code>({ action: "code", id, path, line })

export const explainAll = (id: string, level: Level, signal: AbortSignal) =>
  post<{ note: Note; saved: boolean; switched: string }>(
    { action: "overview", id, level },
    signal
  )

export const clearTalk = (id: string) => post({ action: "clear-talk", id })

export const changeDatabase = (to: string) =>
  post<{ codebases: Listed[] }>({ action: "database", to })

/** Explains something, and gives each line as it comes. */
export async function* explain(
  ask: { id: string; target: string; level: Level },
  signal: AbortSignal
): AsyncGenerator<ExplainLine> {
  yield* linesOf<ExplainLine>(await send("/explain", ask, signal))
}

export type AskCode = {
  id: string
  question: string
  level: Level
  /** What is open on the page. */
  about: string | null
  aloud: boolean
}

export async function* askCode(
  ask: AskCode,
  signal: AbortSignal
): AsyncGenerator<AnswerLine> {
  yield* linesOf<AnswerLine>(await send("/ask", ask, signal))
}
