import { KEEPER_API } from "@/features/keeper/options"
import { MONEY_APIS } from "@/features/money/options"

/** What is sent to these is nobody's business but the person's own. */
const PRIVATE = [KEEPER_API, ...MONEY_APIS]

/** What of a request can be in a report for Sentry. */
type Report = {
  request?: {
    url?: string
    data?: unknown
    cookies?: unknown
    headers?: Record<string, unknown>
  }
}

/** Headers that let someone act as the person who sent them. */
const KEYS = /^(?:cookie|set-cookie|authorization|proxy-authorization)$/i

/**
 * The last look at a report before it leaves for Sentry. The sign-in cookie was in every one: whoever reads it could
 * use the app as that person. What is sent to Secret Keeper and Money goes too (documentation/SECRET_KEEPER.md and
 * documentation/MONEY.md).
 */
export function withoutKeys<T extends Report>(report: T): T {
  const { request } = report
  if (!request) return report
  delete request.cookies
  for (const name of Object.keys(request.headers ?? {}))
    if (KEYS.test(name)) delete request.headers![name]
  if (PRIVATE.some((path) => request.url?.includes(path))) delete request.data
  return report
}

/** The same as a setting, so that most of it is never collected at all. */
export const COLLECTED = {
  cookies: false,
  httpHeaders: {
    request: { deny: ["cookie", "authorization"] },
    response: { deny: ["cookie"] },
  },
}
