/**
 * One voice for a whole session. Pika's panel asks the first service that can speak each time, so the voice may be
 * another one from answer to answer. Here it is picked once and kept. Only when it fails does the next one take over,
 * which then stays, too. It knows nothing of React, so it can be tested with stand-ins.
 */
import {
  switchedText,
  type Failure,
  type Link,
  type Reason,
} from "../lib/chain"
import type { Saying, Walk } from "./speak"

export type SteadyState = {
  speaking: boolean
  /** Why it sounds different from now on, or says nothing. */
  note: string
}

export type SteadyEnv = {
  /** The settings and the device's own voices are there to choose from. */
  ready: () => Promise<unknown>
  /** The services that can speak right now, in the person's order. */
  links: () => Link[]
  /** The device's voice for the browser's service: the one picked if the device has it, else its best. */
  deviceVoice: (picked: string | null) => string | null
  manner: () => Pick<Walk, "language" | "speed">
  /** Has a voice that takes a while to start get ready. */
  warm: (link: Link) => void
  speak: (text: string, walk: Walk) => Saying
  onFail: (link: Link, failure: Failure) => void
  /** Music is turned down meanwhile. */
  hush: (on: boolean) => void
  /** There is one voice at a time: Pika stops talking in its panel. */
  alone: () => void
}

export const START: SteadyState = { speaking: false, note: "" }

const RUN_OUT: Reason[] = ["quota", "busy"]
const why = (link: Link, failure: Failure, next: Link | null) => {
  const to = next?.service.name ?? null
  return RUN_OUT.includes(failure.reason)
    ? switchedText(link.service.name, failure.reason, to)
    : `${failure.message}${to ? ` I switched to ${to}.` : ""}`
}

export function createSteadyVoice(env: SteadyEnv) {
  let state = START
  const listeners = new Set<() => void>()
  let cast: Link | null = null
  let saying: Saying | null = null
  /** Goes up with everything that is said or stopped. Work for an older one ends as soon as it notices. */
  let current = 0

  function set(patch: Partial<SteadyState>) {
    state = { ...state, ...patch }
    listeners.forEach((listener) => listener())
  }

  /** The same voice each time, whatever the lists look like by then. */
  function settle(link: Link | undefined): Link | null {
    if (!link) return null
    if (link.service.id === "browser")
      return {
        ...link,
        slot: { ...link.slot, voice: env.deviceVoice(link.slot.voice) },
      }
    // Asked for in one go, a text has one tone, and can't change its voice halfway.
    return link.key
      ? { ...link, service: { ...link.service, bySentence: false } }
      : link
  }

  function stop() {
    current++
    saying?.stop()
    saying = null
    if (!state.speaking) return
    env.hush(false)
    set({ speaking: false })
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
    /** A new session: picks the voice for it, and has it get ready. */
    async begin() {
      stop()
      cast = null
      set({ note: "" })
      const mine = current
      await env.ready()
      if (mine !== current || cast) return
      cast = settle(env.links()[0])
      if (cast) env.warm(cast)
    },
    /** Says it, instead of anything that is being said. */
    async say(text: string) {
      stop()
      const mine = current
      env.alone()
      env.hush(true)
      set({ speaking: true })
      await env.ready()
      if (mine !== current) return
      const failed = new Set<string>()
      cast ??= settle(env.links()[0])
      if (!cast) set({ note: "Nothing is set up to speak in this browser." })
      while (cast) {
        const link: Link = cast
        let failure: Failure | null = null
        saying = env.speak(text, {
          ...env.manner(),
          links: [link],
          onFail: (_, reason) => {
            failure = reason
          },
        })
        await saying.done
        if (mine !== current) return
        if (!failure) break
        failed.add(link.service.id)
        env.onFail(link, failure)
        // The next one starts over, so that no text is read in two voices.
        cast = settle(
          env.links().find(({ service }) => !failed.has(service.id))
        )
        set({ note: why(link, failure, cast) })
      }
      saying = null
      env.hush(false)
      set({ speaking: false })
    },
  }
}

export type SteadyVoice = ReturnType<typeof createSteadyVoice>
