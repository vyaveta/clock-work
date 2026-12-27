import "server-only"
import { headers } from "next/headers"
import { after } from "next/server"
import z from "zod"
import { auth } from "@/lib/auth"
import { isClosedTo, PAGE_CLOSED } from "@/lib/page-access"
import { fail, ServiceError, type Reason } from "../lib/chain"
import { serviceFor, type Job, type Service } from "../services"
import { keyOf, type Key } from "./keys"
import { rest } from "./state"

const STATUS: Record<Reason, number> = {
  quota: 429,
  busy: 503,
  key: 400,
  setup: 400,
  refused: 422,
  unsupported: 400,
  blocked: 403,
}

/**
 * A POST handler for one of Pika's services: signed in, and problems answered as a `failure` the browser can act on,
 * by going to the next service in the person's list. `pages`: it is there while one of them isn't hidden from them.
 */
export function pikaRoute(
  handle: (userId: string, request: Request) => Promise<Response>,
  pages: string[]
) {
  return async (request: Request) => {
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session)
      return Response.json(
        { failure: { reason: "blocked", message: "Sign in first." } },
        { status: 401 }
      )
    try {
      if (await isClosedTo(session.user.id, ...pages))
        throw fail("blocked", PAGE_CLOSED)
      return await handle(session.user.id, request)
    } catch (error) {
      if (error instanceof ServiceError)
        return Response.json(
          { failure: error.failure },
          { status: STATUS[error.failure.reason] }
        )
      console.error(
        "A Pika request failed",
        error instanceof Error ? error.name : "Error"
      )
      return Response.json(
        {
          failure: {
            reason: "busy",
            message: "Something went wrong. Try again.",
          },
        },
        { status: 500 }
      )
    }
  }
}

/** Which service is asked, as every request says it. */
export const slotShape = z.object({
  service: z.string().max(40),
  credentialId: z.string().max(100).nullable(),
  model: z
    .string()
    .regex(/^[\w@][\w.@:/+-]{0,159}$/)
    .nullable(),
})

export function readInput<S extends z.ZodType>(
  schema: S,
  value: unknown
): z.infer<S> {
  const parsed = schema.safeParse(value)
  if (!parsed.success) throw fail("refused", "That request could not be read.")
  return parsed.data
}

/** Runs one service on the person's key. One that has run out, or whose key is refused, rests from then on. */
export async function withService<T>(
  userId: string,
  job: Job,
  slot: z.infer<typeof slotShape>,
  run: (key: Key, service: Service, model: string) => Promise<T>
): Promise<T> {
  const service = serviceFor(job, slot.service)
  if (!service) throw fail("refused", "Pika doesn't know that service.")
  const key = await keyOf(userId, job, service.id, slot.credentialId)
  try {
    const model = slot.model ?? service.models?.[0]?.id
    // Only for a service that has models to choose from: Google's voices have none.
    if (!model && service.models)
      throw fail(
        "setup",
        `Pick a model for ${service.name} in Pika's settings.`
      )
    return await run(key, service, model ?? "")
  } catch (error) {
    if (error instanceof ServiceError) {
      const { failure } = error
      after(() => rest(userId, job, service.id, key.id, failure))
    }
    throw error
  }
}
