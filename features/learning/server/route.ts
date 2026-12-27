import "server-only"
import { headers } from "next/headers"
import type z from "zod"
import { auth } from "@/lib/auth"
import { refuseHidden } from "@/lib/page-access"
import { LearningError } from "./errors"

/** /api/campaign/learning/files/ask belongs to /campaigns/learning/files: they are named alike. */
const pageOf = (request: Request) =>
  new URL(request.url).pathname.replace("/api/campaign/", "/campaigns/")

/**
 * A POST handler of a campaign: signed in, its page not hidden from them, the body checked, and problems answered in
 * plain words.
 */
export function learningRoute<S extends z.ZodType>(
  schema: S,
  /** What it gives back is sent as JSON, unless it is a response already. */
  handle: (userId: string, input: z.infer<S>) => Promise<unknown>
) {
  return async (request: Request) => {
    const session = await auth.api.getSession({ headers: await headers() })
    if (!session)
      return Response.json({ error: "Sign in first." }, { status: 401 })
    const refused = await refuseHidden(session.user.id, pageOf(request))
    if (refused) return refused

    const parsed = schema.safeParse(await request.json().catch(() => null))
    if (!parsed.success)
      return Response.json(
        { error: parsed.error.issues[0]?.message ?? "Check what you entered." },
        { status: 400 }
      )

    try {
      const result = await handle(session.user.id, parsed.data as z.infer<S>)
      return result instanceof Response ? result : Response.json(result)
    } catch (error) {
      if (error instanceof LearningError)
        return Response.json({ error: error.message }, { status: error.status })
      console.error(
        "A learning request failed",
        error instanceof Error ? error.name : "Error"
      )
      return Response.json(
        { error: "Something went wrong. Try again." },
        { status: 500 }
      )
    }
  }
}
