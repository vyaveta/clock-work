/**
 * Saying words and sentences of a language aloud. A person's recording is the best there is. Without one it is a voice
 * of the device, then one of the services someone set up for Pika, and at last the syllables of a word or the words of a
 * sentence one by one. It knows nothing of React, so it can be tested with stand-ins.
 */
import type { Recording } from "../types"

export type Utterance = {
  text: string
  /** Somebody saying exactly this. */
  recording?: Pick<Recording, "urls"> | null
  slow?: boolean
}

export type VoiceState = {
  /** What is being said. */
  saying: string | null
  /** Nothing here can say this language. */
  mute: boolean
}

export type VoiceEnv = {
  /** Plays some sounds, one after the other. */
  play: (urls: string[], rate: number, signal: AbortSignal) => Promise<void>
  /** Null when the device has no voice for the language. */
  device: () => Promise<
    ((text: string, rate: number, signal: AbortSignal) => Promise<void>) | null
  >
  /** Resolves to whether one of the services could say it. */
  service: (text: string, rate: number, signal: AbortSignal) => Promise<boolean>
  /** Music is turned down meanwhile. */
  hush: (on: boolean) => void
  /** There is one voice at a time: Pika stops talking. */
  alone: () => void
}

/** A little slower than people speak, and slow enough to hear every sound. */
const RATE = { recording: 1, normal: 0.9, slow: 0.6 }

export const START: VoiceState = { saying: null, mute: false }

export function createVoice(env: VoiceEnv) {
  let state = START
  let stopping: AbortController | null = null
  const listeners = new Set<() => void>()
  /** Recordings that couldn't be played. They aren't tried again on this visit. */
  const broken = new Set<string>()

  function set(patch: Partial<VoiceState>) {
    state = { ...state, ...patch }
    listeners.forEach((listener) => listener())
  }

  function stop() {
    stopping?.abort()
    stopping = null
    if (state.saying === null) return
    set({ saying: null })
    env.hush(false)
  }

  async function sayWith(
    { text, recording, slow = false }: Utterance,
    signal: AbortSignal
  ): Promise<boolean> {
    const playing = async (urls: string[]) => {
      const name = urls.join(" ")
      if (broken.has(name)) return false
      try {
        await env.play(urls, slow ? RATE.slow + 0.1 : RATE.recording, signal)
        return true
      } catch {
        if (!signal.aborted) broken.add(name)
        return signal.aborted
      }
    }
    const urls = recording?.urls ?? []
    if (urls.length === 1 && (await playing(urls))) return true
    const rate = slow ? RATE.slow : RATE.normal
    const device = await env.device()
    if (signal.aborted) return true
    if (device)
      try {
        await device(text, rate, signal)
        return true
      } catch {
        // One of the services may still do.
      }
    if (signal.aborted || (await env.service(text, rate, signal))) return true
    // Put together from its parts it sounds stiff, but every sound is right.
    return urls.length > 1 && playing(urls)
  }

  return {
    state: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    stop,
    /** Says it, instead of anything that is being said. False when nothing could. */
    async say(utterance: Utterance): Promise<boolean> {
      stop()
      env.alone()
      const mine = new AbortController()
      stopping = mine
      env.hush(true)
      set({ saying: utterance.text })
      const said = await sayWith(utterance, mine.signal).catch(() => false)
      if (mine.signal.aborted) return true
      stopping = null
      set({ saying: null, mute: !said })
      env.hush(false)
      return said
    },
  }
}

export type Voice = ReturnType<typeof createVoice>

/** How long a recording may take to start before a voice takes over. */
const PATIENCE = 3500

/** One player for all of them: phones let one play by itself only after a touch has started it once. */
let player: HTMLAudioElement | undefined

/** The quiet around the voice that is skipped when recordings follow each other, in seconds. */
const QUIET = { before: 0.2, after: 0.2, afterSyllable: 0.28 }

/** Plays a sound, but for its last `cut` seconds. Fails when it can't be played, or doesn't start soon. */
function playOne(
  url: string,
  rate: number,
  signal: AbortSignal,
  cut = 0
): Promise<void> {
  return new Promise((resolve, reject) => {
    const sound = (player ??= new Audio())
    let over = false
    const end = (settle: () => void) => {
      // The player may be busy with the next sound already.
      if (over) return
      over = true
      clearTimeout(waiting)
      clearTimeout(ending)
      signal.removeEventListener("abort", leave)
      sound.onended = sound.onerror = sound.onplaying = null
      settle()
    }
    const fail = () =>
      end(() => {
        sound.pause()
        reject(new Error("The recording can't be played."))
      })
    const leave = () =>
      end(() => {
        sound.pause()
        resolve()
      })
    const waiting = setTimeout(fail, PATIENCE)
    let ending: ReturnType<typeof setTimeout> | undefined
    signal.addEventListener("abort", leave)
    sound.onplaying = () => {
      clearTimeout(waiting)
      clearTimeout(ending)
      const left = (sound.duration - sound.currentTime - cut) / rate
      if (cut) ending = setTimeout(() => end(resolve), left * 1000)
    }
    sound.onended = () => end(resolve)
    sound.onerror = fail
    sound.src = url
    sound.playbackRate = rate
    sound.play().catch(fail)
  })
}

/** Plays recordings one after the other. */
export async function playRecording(
  urls: string[],
  rate: number,
  signal: AbortSignal
) {
  // The others are fetched meanwhile, so there is no gap between them.
  for (const url of urls.slice(1))
    void fetch(url, { mode: "no-cors", signal }).catch(() => {})
  const last = urls.length - 1
  for (const [at, url] of urls.entries()) {
    if (signal.aborted) return
    await playOne(
      last ? `${url}#t=${QUIET.before}` : url,
      rate,
      signal,
      at === last
        ? 0
        : url.includes("/syllabs/")
          ? QUIET.afterSyllable
          : QUIET.after
    )
  }
}
