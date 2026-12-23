/*
 * Kokoro, a voice that runs entirely on this device. It lives in a worker, so making speech never freezes the page.
 * Nothing is downloaded until someone turns it on in Pika's settings: then the program (2 MB) comes from jsDelivr and
 * the voice (about 92 MB) from Hugging Face, and the browser keeps both. The text to say never leaves the device.
 *
 * Used by features/pika/client/kokoro.ts, and documented in documentation/PIKA.md.
 */
const PROGRAM = "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/dist/kokoro.web.js"
/** What that exact file must add up to. Anything else is not run. */
const FINGERPRINT =
  "6067712fe4c43cdb36c762f860a5ab8d96ea1d9c8882466438eb9f3d0d20be8f"
const VOICE = "onnx-community/Kokoro-82M-v1.0-ONNX"

let kokoro = null

async function program() {
  const response = await fetch(PROGRAM)
  if (!response.ok) throw new Error("The download did not work.")
  const code = await response.arrayBuffer()
  const digest = await crypto.subtle.digest("SHA-256", code)
  const found = [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")
  if (found !== FINGERPRINT)
    throw new Error("The download was not the file Pika expects, so it was not used.")
  const address = URL.createObjectURL(
    new Blob([code], { type: "text/javascript" })
  )
  try {
    return await import(address)
  } finally {
    URL.revokeObjectURL(address)
  }
}

/** The voice comes in several files; the big one is nearly all of it. */
function progress(event) {
  if (event.status === "progress" && event.total > 1_000_000)
    postMessage({ kind: "progress", part: event.loaded / event.total })
}

async function load() {
  const { KokoroTTS } = await program()
  kokoro = await KokoroTTS.from_pretrained(VOICE, {
    dtype: "q8",
    device: "wasm",
    progress_callback: progress,
  })
}

let loading = null

onmessage = async ({ data }) => {
  const { id, kind, text, voice, speed } = data
  try {
    loading ??= load()
    await loading
    if (kind === "load") return postMessage({ kind: "done", id })
    const { audio, sampling_rate: rate } = await kokoro.generate(text, {
      voice,
      speed,
    })
    postMessage({ kind: "done", id, audio, rate }, [audio.buffer])
  } catch (error) {
    if (!kokoro) loading = null
    postMessage({
      kind: "failed",
      id,
      message: error instanceof Error ? error.message : String(error),
    })
  }
}
