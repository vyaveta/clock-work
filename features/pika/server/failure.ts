import "server-only"
import { fail, nextPacificDay, ServiceError, type Reason } from "../lib/chain"

/** Every text in an answer that says what went wrong, whatever the service calls it. */
function said(body: unknown) {
  const words: string[] = []
  const walk = (value: unknown, depth: number) => {
    if (depth > 6 || !value || typeof value !== "object") return
    for (const item of Object.values(value))
      if (typeof item === "string") words.push(item)
      else walk(item, depth + 1)
  }
  walk(body, 0)
  return words.join(" ").slice(0, 4000)
}

/** When the service said to come back: in a header, or as Google's "retryDelay": "34s". */
function retryTime(headers: Headers, text: string, now: Date) {
  const header = headers.get("retry-after")
  const seconds = header ? Number(header) : NaN
  if (Number.isFinite(seconds) && seconds > 0)
    return new Date(now.getTime() + seconds * 1000)
  const date = header ? new Date(header) : null
  if (date && !Number.isNaN(date.getTime()) && date > now) return date
  const delay = /(?:^|\s)(\d+(?:\.\d+)?)s(?:\s|$)/.exec(text)
  return delay ? new Date(now.getTime() + Number(delay[1]) * 1000) : undefined
}

const LONG_WAIT_MS = 5 * 60_000

/** Turns a service's refusal into one of Pika's own reasons, with words the person can act on. */
export function readFailure(
  name: string,
  status: number,
  headers: Headers,
  body: unknown,
  now = new Date()
): ServiceError {
  const text = said(body)
  const has = (pattern: RegExp) => pattern.test(text)
  const problem = (reason: Reason, message: string, until?: Date) =>
    fail(reason, message, until)

  if (has(/BILLING_DISABLED/))
    return problem(
      "setup",
      `${name} needs a billing account on the key's Google Cloud project.`
    )
  if (has(/SERVICE_DISABLED/))
    return problem(
      "setup",
      `${name} is not turned on for this key's Google Cloud project.`
    )
  if (has(/model_terms_required|terms acceptance/i))
    return problem(
      "setup",
      `${name} wants you to accept this model's terms first, in its console.`
    )
  if (
    has(/missing_permissions|insufficient_permissions|API_KEY_SERVICE_BLOCKED/)
  )
    return problem(
      "setup",
      `This ${name} key is not allowed to do that. Give it that permission, or make another key.`
    )
  if (has(/insufficient_credits|quota_exceeded/i) || status === 402)
    return problem("quota", `${name}'s allowance is used up.`)
  if (
    status === 401 ||
    has(/API_KEY_INVALID|invalid_api_key|authentication_error/)
  )
    return problem(
      "key",
      `${name} did not accept the key. Check it under Credentials.`
    )
  if (
    has(/voice_not_found|voice_access_denied|voice\b.*does not exist/i) ||
    status === 404
  )
    return problem(
      "setup",
      has(/voice/i)
        ? `That ${name} voice is not available to this account. Pick another.`
        : `That ${name} model is not available to this key. Pick another.`
    )
  if (status === 429 || has(/RESOURCE_EXHAUSTED|rate_limit_exceeded/)) {
    const until = retryTime(headers, text, now)
    const daily = has(/PerDay|per day|\(RPD\)|\(TPD\)|\(ASD\)/i)
    if (daily)
      return problem(
        "quota",
        `${name}'s free allowance for today is used up.`,
        // Google starts a new day at midnight in California, and its retry time only covers the minute.
        has(/PerDay/) ? nextPacificDay(now) : until
      )
    return until && until.getTime() - now.getTime() > LONG_WAIT_MS
      ? problem("quota", `${name}'s free allowance is used up for now.`, until)
      : problem(
          "busy",
          `${name} gets no more than a few requests a minute.`,
          until
        )
  }
  if (status === 403)
    return problem("key", `${name} did not allow this key to do that.`)
  if (status >= 500)
    return problem("busy", `${name} is not answering right now.`)
  return problem("refused", `${name} could not take that request.`)
}

export type Fetcher = typeof fetch

/** Calls a service, and turns anything but a good answer into a ServiceError. */
export async function call(
  name: string,
  url: string,
  init: RequestInit & { timeoutMs?: number },
  fetcher: Fetcher = fetch
): Promise<Response> {
  const { timeoutMs = 25_000, ...rest } = init
  let response: Response
  try {
    response = await fetcher(url, {
      ...rest,
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (error) {
    throw error instanceof Error && error.name === "TimeoutError"
      ? fail("busy", `${name} took too long to answer.`)
      : fail("busy", `Could not reach ${name}.`)
  }
  if (response.ok) return response
  const body: unknown = await response.json().catch(() => null)
  throw readFailure(name, response.status, response.headers, body)
}

/** A good answer that holds nothing usable. */
export const emptyAnswer = (name: string) =>
  fail("refused", `${name} answered with nothing.`)
