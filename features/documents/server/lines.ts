import "server-only"
import { after } from "next/server"

/**
 * An answer that is sent a line of JSON at a time, as it comes. The work goes on to its end when nobody is listening
 * any more, so that what was said can still be kept.
 */
export function lines<Line>(
  /** What is said in the log when it goes wrong: "Answering about a file". */
  what: string,
  work: (send: (line: Line) => void, left: AbortSignal) => Promise<void>,
  /** The line that says so to the person. */
  failed: (message: string) => Line
): Response {
  const left = new AbortController()
  const encoder = new TextEncoder()
  let job = Promise.resolve()
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (line: Line) => {
        if (!left.signal.aborted)
          controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`))
      }
      job = work(send, left.signal)
        .catch((error: unknown) => {
          console.error(
            `${what} failed`,
            error instanceof Error ? error.name : "Error"
          )
          send(failed("Something went wrong. Try again."))
        })
        .finally(() => {
          if (!left.signal.aborted) controller.close()
        })
    },
    cancel() {
      left.abort()
    },
  })
  after(() => job)
  return new Response(body, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      // Squeezing it together would hold the words back.
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  })
}
