import { headers } from "next/headers"
import { LearningError } from "@/features/learning/server/errors"
import { MONEY_PAGE } from "@/features/money/options"
import { openFile } from "@/features/money/server/service"
import { auth } from "@/lib/auth"
import { refuseHidden } from "@/lib/page-access"

export const maxDuration = 30

/** A kept screenshot or voice message. Only its owner gets it, and it never changes, so the browser may keep it. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session) return new Response("Sign in first.", { status: 401 })
  const refused = await refuseHidden(session.user.id, MONEY_PAGE)
  if (refused) return refused

  const { id } = await params
  if (!/^[\w-]{1,60}$/.test(id))
    return new Response("Not found", { status: 404 })
  let file: Awaited<ReturnType<typeof openFile>>
  try {
    file = await openFile(session.user.id, id)
  } catch (error) {
    if (error instanceof LearningError)
      return new Response(error.message, { status: error.status })
    console.error("Opening a money file failed", (error as Error)?.name)
    return new Response("Something went wrong.", { status: 500 })
  }

  const size = file.bytes.length
  const common = {
    "Content-Type": file.type,
    "Cache-Control": "private, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
    // Opened by itself it can't run anything.
    "Content-Security-Policy": "default-src 'none'; sandbox",
    "Accept-Ranges": "bytes",
  }
  // Safari only plays a sound that it can ask for in pieces.
  const asked = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "")
  if (asked && (asked[1] || asked[2])) {
    const start = asked[1]
      ? Number(asked[1])
      : Math.max(0, size - Number(asked[2]))
    const end =
      asked[1] && asked[2] ? Math.min(Number(asked[2]), size - 1) : size - 1
    if (start > end || start >= size)
      return new Response(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${size}` },
      })
    return new Response(new Uint8Array(file.bytes.subarray(start, end + 1)), {
      status: 206,
      headers: { ...common, "Content-Range": `bytes ${start}-${end}/${size}` },
    })
  }
  return new Response(new Uint8Array(file.bytes), { headers: common })
}
