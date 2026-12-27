/** Hearing one request, with the first service in the person's list that can. */
import { fail, failureOf, type Failure } from "../lib/chain"
import { Listener, loudness, Resampler, toPcm16, toWav } from "../lib/pcm"
import { askToListen } from "./api"
import { setMeter } from "./audio"
import { hearInBrowser } from "./browser-voice"
import { openMic } from "./mic"
import type { Walk } from "./speak"

export type Listening = {
  /** What was said. Empty when nothing was. Fails when the microphone can't be used, or no service could hear it. */
  words: Promise<string>
  /** Stops listening and uses what was said so far. */
  finish: () => void
  cancel: () => void
}

type Watch = {
  /** The words so far, from a service that hears them as they are said. */
  onWords: (words: string) => void
  /** The microphone is being turned on, is on, or is off again while the words are worked out. */
  onPhase: (phase: "opening" | "listening" | "hearing") => void
}

/** The longest is about what the server takes. */
const THINKING = { pause: 2_500, patience: 25_000, longest: 110_000 }

/** Records until the person stops talking. Null when nothing was said. */
function record(
  signal: AbortSignal,
  finishing: AbortSignal,
  listener: Listener,
  onOpen: () => void
) {
  return new Promise<Uint8Array<ArrayBuffer> | null>((resolve, reject) => {
    const chunks: Int16Array[] = []
    let level = 0
    let resampler: Resampler | null = null
    let over = false
    let close = () => {}
    const end = (settle: () => void) => {
      if (over) return
      over = true
      close()
      setMeter(null)
      settle()
    }
    const use = () =>
      end(() =>
        resolve(
          listener.state === "waiting" || listener.state === "nothing"
            ? null
            : toWav(chunks)
        )
      )
    signal.addEventListener("abort", () => end(() => resolve(null)))
    finishing.addEventListener("abort", use)

    openMic((samples, rate) => {
      if (over) return
      resampler ??= new Resampler(rate)
      level = loudness(samples)
      chunks.push(toPcm16(resampler.push(samples)))
      const state = listener.hear(level, (samples.length / rate) * 1000)
      if (state === "done" || state === "nothing") use()
    }).then(
      (mic) => {
        close = mic.close
        // It was stopped before the browser had asked for permission.
        if (over) return mic.close()
        setMeter(() => level)
        onOpen()
      },
      (error) => end(() => reject(error))
    )
  })
}

export function listen(
  {
    links,
    language,
    learning,
    thinking = false,
    onFail,
  }: Omit<Walk, "speed"> & {
    /** They are learning this language, so what they say has mistakes that count. */
    learning?: boolean
    /** They have to think about what they say, so a pause doesn't end it as soon. */
    thinking?: boolean
  },
  { onWords, onPhase }: Watch
): Listening {
  const cancelling = new AbortController()
  const finishing = new AbortController()
  const { signal } = cancelling
  const open = () => onPhase("listening")

  const words = (async () => {
    let recording: Uint8Array<ArrayBuffer> | null = null
    let last: Failure | null = null
    for (const [at, link] of links.entries()) {
      try {
        if (link.service.id === "browser") {
          onPhase("opening")
          const hearing = hearInBrowser(language, { onOpen: open, onWords })
          const cancel = () => hearing.cancel()
          const finish = () => hearing.finish()
          signal.addEventListener("abort", cancel)
          finishing.signal.addEventListener("abort", finish)
          try {
            return await hearing.words
          } finally {
            signal.removeEventListener("abort", cancel)
            finishing.signal.removeEventListener("abort", finish)
          }
        }
        // One recording does for every service that takes one, so nobody has to say it twice.
        if (!recording) {
          onPhase("opening")
          recording = await record(
            signal,
            finishing.signal,
            new Listener(thinking ? THINKING : undefined),
            open
          )
          if (!recording) return ""
        }
        onPhase("hearing")
        return await askToListen(
          link,
          recording,
          { language, learning },
          signal
        )
      } catch (error) {
        if (signal.aborted) return ""
        last = failureOf(error)
        // Without the microphone there is nothing for the others to hear either.
        if (last.reason === "blocked") throw error
        onFail(link, last, links[at + 1] ?? null)
      }
    }
    throw last
      ? fail(last.reason, last.message)
      : fail(
          "unsupported",
          "Nothing is set up to hear you in this browser. Pick a service under Listening in Pika's settings, or type instead."
        )
  })()

  return {
    words,
    finish: () => finishing.abort(),
    cancel: () => cancelling.abort(),
  }
}
