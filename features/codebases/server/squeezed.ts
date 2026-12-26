import "server-only"

/** From here on it is worth the work. */
const LARGE = 300_000

/**
 * An answer as JSON. The map of thousands of files is several megabytes, and hosts limit how large an answer can be, so
 * a large one is sent squeezed together, to about a tenth. Browsers unpack it by themselves.
 */
export function squeezed(value: unknown): Response {
  const text = JSON.stringify(value)
  if (text.length < LARGE)
    return new Response(text, {
      headers: { "Content-Type": "application/json" },
    })
  return new Response(
    new Blob([text]).stream().pipeThrough(new CompressionStream("gzip")),
    {
      headers: {
        "Content-Type": "application/json",
        "Content-Encoding": "gzip",
      },
    }
  )
}
