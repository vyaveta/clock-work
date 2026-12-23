/** Choosing which services are used and in which order, in a way that makes sense without knowing how they work. */
import { serviceFor, type ListedJob, type ServiceId } from "../services"
import { move, type PikaSettings, type Slot } from "../settings"
import type { SavedKey } from "./chain"

export const inUse = (slots: Slot[]) => slots.filter((slot) => slot.on)

/** It costs nothing and never runs out, so whatever is below it only gets a turn where it doesn't work. */
const isEndless = (job: ListedJob, slot: Slot) =>
  serviceFor(job, slot.service)?.cost === "free"

/**
 * Turns one on, last in line, but ahead of the ones that never run out: behind them it would never be used. The
 * browser is what is left when nothing else works, so it always starts at the end.
 */
export function turnOn(
  job: ListedJob,
  slots: Slot[],
  service: ServiceId
): Slot[] {
  const slot = slots.find((item) => item.service === service)
  if (!slot || slot.on) return slots
  const used = inUse(slots)
  const endless =
    service === "browser" ? -1 : used.findIndex((item) => isEndless(job, item))
  const place = endless < 0 ? used.length : endless
  return [
    ...used.slice(0, place),
    { ...slot, on: true },
    ...used.slice(place),
    ...slots.filter((item) => !item.on && item !== slot),
  ]
}

export function turnOff(slots: Slot[], service: ServiceId): Slot[] {
  const off = slots.map((slot) =>
    slot.service === service ? { ...slot, on: false } : slot
  )
  return [...inUse(off), ...off.filter((slot) => !slot.on)]
}

/** Moves one of those in use to another place among them. */
export function reorder(slots: Slot[], from: number, to: number): Slot[] {
  return [...move(inUse(slots), from, to), ...slots.filter((slot) => !slot.on)]
}

/**
 * What works best first, and what never runs out last. The ones that can cost money are left out: they are only ever
 * turned on by hand.
 */
const BEST: Record<ListedJob, ServiceId[]> = {
  think: ["gemini", "groq", "openrouter", "cloudflare", "nvidia"],
  listen: ["groq", "gemini", "elevenlabs", "browser"],
  speak: ["elevenlabs", "gemini", "groq", "kokoro", "browser"],
}

/** Turns on every service that costs nothing and has a key. What the person had turned on themself stays on. */
export function arrange(
  job: ListedJob,
  slots: Slot[],
  keys: SavedKey[],
  {
    english = true,
    kokoro = false,
  }: {
    /** They speak English with it, so a voice that only speaks English will do. */
    english?: boolean
    /** The voice is on this device already. */
    kokoro?: boolean
  } = {}
): Slot[] {
  const fits = (id: ServiceId) => {
    const service = serviceFor(job, id)
    if (!service || (service.english && !english)) return false
    if (id === "kokoro") return kokoro
    return (
      !service.credential || keys.some((key) => key.type === service.credential)
    )
  }
  const best = BEST[job].filter(fits)
  const own = inUse(slots)
    .map((slot) => slot.service)
    .filter((id) => !best.includes(id))
  return [...best, ...own].reduce(
    (list, id) => turnOn(job, list, id),
    slots.map((slot) => ({ ...slot, on: false }))
  )
}

/** Everything set up from the keys someone has, in one go. */
export const arrangeAll = (
  settings: PikaSettings,
  keys: SavedKey[],
  has: { english?: boolean; kokoro?: boolean }
): Pick<PikaSettings, ListedJob> => ({
  think: arrange("think", settings.think, keys, has),
  listen: arrange("listen", settings.listen, keys, has),
  speak: arrange("speak", settings.speak, keys, has),
})
