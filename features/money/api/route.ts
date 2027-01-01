import "server-only"
import { LearningError } from "@/features/learning/server/errors"
import { isAdmin } from "@/lib/account-policy"
import { atHome } from "../server/home"
import { ApiError, answer } from "./core"
import { endpointFor } from "./endpoints"
import { useKey as checkKey } from "./keys"

/**
 * The door for other apps: first the key, then how often it knocked, then who it belongs to, then the request itself.
 * Nothing is read from a database before all of that is fine.
 */

/** Far more than a payment needs. */
const MOST_BYTES = 50_000

const todayIn = (zone: string) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date())

const problem = (
  { status, code, message }: Pick<ApiError, "status" | "code" | "message">,
  headers: HeadersInit = {}
) =>
  Response.json(
    { error: { code, message } },
    { status, headers: { "Cache-Control": "no-store", ...headers } }
  )

async function readBody(request: Request) {
  const text = await request.text()
  if (text.length > MOST_BYTES)
    throw new ApiError(400, "invalid_request", "That is too much at once.")
  try {
    return JSON.parse(text || "{}") as unknown
  } catch {
    throw new ApiError(400, "invalid_request", "The body is not JSON.")
  }
}

/** Names the field that isn't right, as the other app calls it. */
function check(
  shape: {
    safeParse: (
      value: unknown
    ) => ReturnType<import("zod").ZodType["safeParse"]>
  },
  value: unknown
) {
  const parsed = shape.safeParse(value)
  if (parsed.success) return parsed.data
  const [issue] = parsed.error.issues
  const where = issue.path.join(".")
  throw new ApiError(
    400,
    "invalid_request",
    where ? `${where}: ${issue.message}` : issue.message
  )
}

export async function serve(
  request: Request,
  { params }: { params: Promise<{ path: string[] }> }
): Promise<Response> {
  try {
    const [, token] =
      /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "") ?? []
    const key = token ? await checkKey(token) : null
    if (key?.kind === "busy")
      return problem(
        {
          status: 429,
          code: "rate_limited",
          message: `Too many requests. Try again in ${key.seconds} seconds.`,
        },
        { "Retry-After": String(key.seconds) }
      )
    if (key?.kind !== "ok")
      return problem(
        {
          status: 401,
          code: "unauthorized",
          message:
            "Send a key that works: Authorization: Bearer cwk_… An admin makes one in Clock Work, under Admin, API.",
        },
        { "WWW-Authenticate": "Bearer" }
      )
    const { caller } = key
    // Asked every time: a key must not outlive what its owner may do.
    if (!(await isAdmin(caller.userId)))
      throw new ApiError(
        403,
        "forbidden",
        "The owner of this key isn't an admin any more."
      )

    const { found, match, methods } = endpointFor(
      request.method,
      (await params).path
    )
    if (!found)
      throw new ApiError(404, "not_found", "There is no such address.")
    if (!match)
      return problem(
        {
          status: 405,
          code: "method_not_allowed",
          message: `This address takes ${methods.join(" and ")}.`,
        },
        { Allow: methods.join(", ") }
      )
    const { endpoint, id } = match
    if (endpoint.writes && !caller.canWrite)
      throw new ApiError(403, "forbidden", "This key may only read.")
    const query = check(
      endpoint.query ?? { safeParse: () => ({ success: true, data: {} }) },
      Object.fromEntries(new URL(request.url).searchParams)
    )
    const body = endpoint.body
      ? check(endpoint.body, await readBody(request))
      : null

    const result = await atHome(caller.userId, (database, currency, zone) =>
      answer(
        database,
        {
          owner: caller.userId,
          currency,
          today: todayIn(zone),
          key: {
            id: caller.keyId,
            name: caller.name,
            canWrite: caller.canWrite,
          },
        },
        endpoint.id,
        { id, query, body }
      )
    )
    return Response.json(result.body, {
      status: result.status ?? 200,
      headers: { "Cache-Control": "no-store" },
    })
  } catch (error) {
    if (error instanceof ApiError) return problem(error)
    if (error instanceof LearningError)
      // What exactly is wrong with the owner's database is not for the other app.
      return problem({
        status: 503,
        code: "database_unavailable",
        message: "The owner's database didn't answer. Try again in a moment.",
      })
    console.error("The money API failed", (error as Error)?.name)
    return problem({
      status: 500,
      code: "server_error",
      message: "Something went wrong here. Try again.",
    })
  }
}
