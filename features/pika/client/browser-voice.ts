/** The speech that is built into the browser: free, with no key and nothing to set up. */
import { fail } from "../lib/chain"

/* Listening. The types are written out because TypeScript doesn't know this part of the browser yet. */

type Heard = {
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>
}
type Recognizer = {
  lang: string
  interimResults: boolean
  continuous: boolean
  onstart: (() => void) | null
  onresult: ((event: Heard) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}

const recognizer = () => {
  if (typeof window === "undefined") return null
  const known = window as unknown as {
    SpeechRecognition?: new () => Recognizer
    webkitSpeechRecognition?: new () => Recognizer
  }
  return known.SpeechRecognition ?? known.webkitSpeechRecognition ?? null
}

export const canHear = () => recognizer() !== null

export type Hearing = {
  /** What was said. Empty when nothing was. */
  words: Promise<string>
  /** Stops listening and uses what was said so far. */
  finish: () => void
  cancel: () => void
}

/** Listens until the person pauses. */
export function hearInBrowser(
  language: string,
  {
    onOpen,
    onWords,
  }: {
    /** The microphone is on: the browser was allowed to use it. */
    onOpen: () => void
    onWords: (words: string) => void
  }
): Hearing {
  const Recognizer = recognizer()
  if (!Recognizer)
    return {
      words: Promise.reject(
        fail("unsupported", "This browser can't turn speech into text.")
      ),
      finish: () => {},
      cancel: () => {},
    }
  const ears = new Recognizer()
  ears.lang = language || navigator.language
  ears.interimResults = true
  ears.continuous = false
  const words = new Promise<string>((resolve, reject) => {
    let heard = ""
    ears.onstart = onOpen
    ears.onresult = ({ results }) => {
      heard = Array.from(results, (result) => result[0].transcript)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim()
      onWords(heard)
    }
    ears.onerror = ({ error }) => {
      // Neither is a failure: nothing was said, or it was stopped.
      if (error === "no-speech" || error === "aborted") return
      reject(
        error === "not-allowed" || error === "audio-capture"
          ? fail(
              "blocked",
              error === "not-allowed"
                ? "Pika needs the microphone for that. Allow it from the icon beside the page's address, then try again."
                : "No microphone was found on this device."
            )
          : error === "network" || error === "service-not-allowed"
            ? fail(
                "unsupported",
                "This browser couldn't reach its speech service."
              )
            : fail(
                "unsupported",
                "This browser can't listen for that language."
              )
      )
    }
    // Always comes last, also after an error.
    ears.onend = () => resolve(heard)
    ears.start()
  })
  return { words, finish: () => ears.stop(), cancel: () => ears.abort() }
}

/* Speaking. */

export const canSpeak = () =>
  typeof window !== "undefined" && "speechSynthesis" in window

/** It made no sound. It is passed over for a while, so that not every answer waits for it again. */
let silentUntil = 0
const SILENT_MS = 5 * 60_000
export const isSilent = () => Date.now() < silentUntil

/** The device's voices. Some browsers only know them a moment after the page has loaded. */
export function deviceVoices(): SpeechSynthesisVoice[] {
  return canSpeak() ? speechSynthesis.getVoices() : []
}

export function onDeviceVoices(changed: () => void) {
  if (!canSpeak()) return () => {}
  speechSynthesis.addEventListener("voiceschanged", changed)
  return () => speechSynthesis.removeEventListener("voiceschanged", changed)
}

/** Some browsers only know their voices a moment after they were asked. */
export const voicesReady = () =>
  new Promise<void>((resolve) => {
    if (!canSpeak() || deviceVoices().length) return resolve()
    const done = () => {
      clearTimeout(waiting)
      forget()
      resolve()
    }
    const waiting = setTimeout(done, 1200)
    const forget = onDeviceVoices(done)
  })

const sameLanguage = (voice: SpeechSynthesisVoice, language: string) =>
  voice.lang.replace("_", "-").split("-")[0].toLowerCase() ===
  language.split("-")[0].toLowerCase()

/** The voices for a language, the most natural first: newer ones say so in their name. */
export function voicesFor(language: string) {
  const wanted = language || navigator.language
  const exact = (voice: SpeechSynthesisVoice) =>
    voice.lang.replace("_", "-").toLowerCase() === wanted.toLowerCase()
  const score = (voice: SpeechSynthesisVoice) =>
    (/natural|neural|premium|enhanced|siri/i.test(voice.name) ? 8 : 0) +
    (/google/i.test(voice.name) ? 4 : 0) +
    (exact(voice) ? 2 : 0) +
    (voice.default ? 1 : 0)
  return deviceVoices()
    .filter((voice) => sameLanguage(voice, wanted))
    .sort((a, b) => score(b) - score(a))
}

/** An utterance the page forgets about never says that it has ended, in some browsers. */
let speaking: SpeechSynthesisUtterance | null = null

const START_MS = 5_000

export function sayInBrowser(
  text: string,
  options: {
    voice: string | null
    language: string
    speed: number
    signal: AbortSignal
  }
): Promise<void> {
  const { voice, language, speed, signal } = options
  if (!canSpeak())
    return Promise.reject(fail("unsupported", "This browser has no voices."))
  return new Promise((resolve, reject) => {
    const utterance = new SpeechSynthesisUtterance(text)
    const chosen =
      deviceVoices().find((item) => item.voiceURI === voice) ??
      voicesFor(language)[0]
    if (chosen) {
      utterance.voice = chosen
      utterance.lang = chosen.lang
    } else if (language) utterance.lang = language
    utterance.rate = speed

    const stop = () => speechSynthesis.cancel()
    const end = (settle: () => void) => {
      clearTimeout(waiting)
      signal.removeEventListener("abort", stop)
      if (speaking === utterance) speaking = null
      settle()
    }
    // Now and then a browser takes the words and never says them, or says at once that it is done.
    let started = false
    const silent = () => {
      silentUntil = Date.now() + SILENT_MS
      end(() =>
        reject(fail("unsupported", "This browser's own voice made no sound."))
      )
    }
    const waiting = setTimeout(() => {
      silent()
      stop()
    }, START_MS)
    utterance.onstart = () => {
      started = true
      silentUntil = 0
      clearTimeout(waiting)
    }
    utterance.onend = () =>
      started || signal.aborted ? end(resolve) : silent()
    utterance.onerror = ({ error }) => {
      if (error === "canceled" || error === "interrupted") return end(resolve)
      if (error !== "not-allowed") return silent()
      end(() =>
        reject(
          fail(
            "blocked",
            "The browser only lets Pika speak after you click or type something."
          )
        )
      )
    }
    signal.addEventListener("abort", stop)
    speaking = utterance
    speechSynthesis.speak(utterance)
  })
}
