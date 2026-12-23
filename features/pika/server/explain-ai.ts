import "server-only"
import { LearningError } from "@/features/learning/server/errors"
import { fail, ServiceError } from "../lib/chain"
import { readFailure } from "./failure"

type CallError = {
  name?: string
  statusCode?: number
  responseHeaders?: Record<string, string>
  responseBody?: string
  lastError?: unknown
}

/** What went wrong when an AI was asked, as one of Pika's own reasons. */
export function explainAi(name: string, error: unknown): ServiceError {
  if (error instanceof ServiceError) return error
  if (error instanceof LearningError) return fail("setup", error.message)
  const cause = ((error as CallError | null)?.lastError ??
    error) as CallError | null
  if (cause?.name === "TimeoutError" || cause?.name === "AbortError")
    return fail("busy", `${name} took too long to answer.`)
  // Below that, it had said yes, and the answer broke off.
  if (typeof cause?.statusCode === "number" && cause.statusCode >= 400)
    return readFailure(
      name,
      cause.statusCode,
      new Headers(cause.responseHeaders),
      { text: cause.responseBody ?? "" }
    )
  // The message is not logged: an AI error can hold the whole request.
  console.error("A Pika AI call failed", { name: cause?.name })
  return fail("busy", `${name} could not answer right now.`)
}
