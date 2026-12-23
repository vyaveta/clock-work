/** Saying a reply aloud, with the first voice in the person's list that can. */
import { fail, failureOf, type Failure, type Link } from "../lib/chain"
import { partsFor, spoken } from "../lib/speech"
import { askToSpeak } from "./api"
import { audioContext, decode, Player, setMeter } from "./audio"
import { sayInBrowser } from "./browser-voice"
import { sayWithKokoro } from "./kokoro"

/** The services to try, in order, and what to tell the person when one gives way to the next. */
export type Walk = {
  links: Link[]
  language: string
  speed: number
  onFail: (link: Link, failure: Failure, next: Link | null) => void
}

export type Saying = {
  /** Resolves when it has been said, was stopped, or nothing could say it. */
  done: Promise<void>
  stop: () => void
}

let player: Player | null = null

/** What was said before, so that a phrase like "Done." is only ever paid for once. */
const said = new Map<string, Promise<AudioBuffer>>()
const REMEMBERED = 60
const SHORT = 90

async function make(
  link: Link,
  text: string,
  walk: Walk,
  signal: AbortSignal
): Promise<AudioBuffer> {
  if (link.service.id !== "kokoro")
    return decode(await askToSpeak(link, text, walk, signal)).catch((error) => {
      if (signal.aborted) throw error
      throw fail(
        "refused",
        `${link.service.name} sent sound that can't be played.`
      )
    })
  const [first] = link.service.voices as { id: string }[]
  const { samples, rate } = await sayWithKokoro(
    text,
    link.slot.voice ?? first.id,
    walk.speed
  )
  const sound = audioContext().createBuffer(1, samples.length, rate)
  sound.copyToChannel(samples, 0)
  return sound
}

function soundOf(link: Link, text: string, walk: Walk, signal: AbortSignal) {
  if (text.length > SHORT) return make(link, text, walk, signal)
  const { service, slot } = link
  const name = [service.id, slot.model, slot.voice, walk.speed, text].join("|")
  const kept = said.get(name)
  if (kept) return kept
  const made = make(link, text, walk, signal)
  said.set(name, made)
  // Only what worked is kept.
  made.catch(() => said.delete(name))
  if (said.size > REMEMBERED) said.delete(said.keys().next().value!)
  return made
}

/** Says each part, getting the next one ready meanwhile. `onSaid` counts what has been heard. */
async function sayParts(
  link: Link,
  parts: string[],
  walk: Walk,
  signal: AbortSignal,
  onSaid: (count: number) => void
) {
  if (link.service.id === "browser") {
    for (const [index, text] of parts.entries()) {
      if (signal.aborted) return
      await sayInBrowser(text, {
        voice: link.slot.voice,
        language: walk.language,
        speed: walk.speed,
        signal,
      })
      onSaid(index + 1)
    }
    return
  }
  player ??= new Player()
  const speaker = player
  setMeter(() => speaker.level())
  let next: Promise<AudioBuffer> | null = soundOf(link, parts[0], walk, signal)
  for (const index of parts.keys()) {
    const sound = await next!
    if (signal.aborted) return
    next =
      index + 1 < parts.length
        ? soundOf(link, parts[index + 1], walk, signal)
        : null
    // Its failure is dealt with when it is its turn.
    next?.catch(() => {})
    await speaker.play(sound)
    if (signal.aborted) return
    onSaid(index + 1)
  }
}

export function speak(text: string, walk: Walk): Saying {
  const stopping = new AbortController()
  const { signal } = stopping
  const done = (async () => {
    let left = spoken(text)
    for (const [at, link] of walk.links.entries()) {
      const parts = partsFor(left, link.service)
      if (!parts.length || signal.aborted) return
      let heard = 0
      try {
        await sayParts(link, parts, walk, signal, (count) => {
          heard = count
        })
        return
      } catch (error) {
        if (signal.aborted) return
        // The next voice carries on where this one gave up.
        left = parts.slice(heard).join(" ")
        walk.onFail(link, failureOf(error), walk.links[at + 1] ?? null)
      }
    }
  })().finally(() => setMeter(null))
  return {
    done,
    stop() {
      stopping.abort()
      player?.stop()
    },
  }
}
