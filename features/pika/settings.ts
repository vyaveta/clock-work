/** How someone has set up Pika. Kept as one JSON value, and read forgivingly: a part that can't be read is the default. */
import z from "zod"
import {
  SERVICES,
  serviceFor,
  type Job,
  type ListedJob,
  type ServiceId,
} from "./services"

/** A service in one of the lists. The order of the list is the order they are tried in. */
export type Slot = {
  service: ServiceId
  on: boolean
  /** Which saved key. Null: the newest one for that service. */
  credentialId: string | null
  /** Null: the service's usual one. */
  model: string | null
  voice: string | null
}

export type PikaSettings = {
  version: 1
  think: Slot[]
  listen: Slot[]
  speak: Slot[]
  live: Slot
  /** When Pika answers aloud: when it was spoken to, always, or never. */
  replies: "voice" | "always" | "never"
  /** Listens again after an answer, until there is nothing more to say. */
  handsFree: boolean
  /** The language to listen for and speak in, like "en-US". Empty: the browser's. */
  language: string
  /** How fast it speaks: 1 is normal. */
  speed: number
}

const id = z.string().trim().min(1).max(200)

const slotShape = z.object({
  service: z.string().max(40),
  on: z.boolean(),
  credentialId: id.nullable().catch(null),
  model: id.nullable().catch(null),
  voice: id.nullable().catch(null),
})

const LISTED: ListedJob[] = ["think", "listen", "speak"]

const slotFor = (service: ServiceId, on = false): Slot => ({
  service,
  on,
  credentialId: null,
  model: null,
  voice: null,
})

/** What works for everyone, with no key: the built-in commands and the browser's own voice. */
export const defaultSettings = (): PikaSettings => ({
  version: 1,
  think: SERVICES.think.map(({ id }) => slotFor(id)),
  listen: SERVICES.listen.map(({ id }) => slotFor(id, id === "browser")),
  speak: SERVICES.speak.map(({ id }) => slotFor(id, id === "browser")),
  live: slotFor("gemini"),
  replies: "voice",
  handsFree: false,
  language: "",
  speed: 1,
})

function readSlot(job: Job, value: unknown): Slot | null {
  const parsed = slotShape.safeParse(value)
  if (!parsed.success) return null
  const service = serviceFor(job, parsed.data.service)
  return service ? { ...parsed.data, service: service.id } : null
}

/** The saved order, with each service once. One that is new to the app goes last, turned off. */
function readList(job: ListedJob, value: unknown): Slot[] {
  const slots: Slot[] = []
  for (const item of Array.isArray(value) ? value : []) {
    const slot = readSlot(job, item)
    if (slot && !slots.some((other) => other.service === slot.service))
      slots.push(slot)
  }
  if (!slots.length) return defaultSettings()[job]
  for (const { id } of SERVICES[job])
    if (!slots.some((slot) => slot.service === id)) slots.push(slotFor(id))
  return slots
}

export const LANGUAGE = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/

export function readSettings(value: unknown): PikaSettings {
  const defaults = defaultSettings()
  if (!value || typeof value !== "object") return defaults
  const saved = value as Record<string, unknown>
  const settings = { ...defaults }
  for (const job of LISTED) settings[job] = readList(job, saved[job])
  settings.live = readSlot("live", saved.live) ?? defaults.live
  if (/^(voice|always|never)$/.test(String(saved.replies)))
    settings.replies = saved.replies as PikaSettings["replies"]
  settings.handsFree = saved.handsFree === true
  if (typeof saved.language === "string" && LANGUAGE.test(saved.language))
    settings.language = saved.language
  if (typeof saved.speed === "number" && Number.isFinite(saved.speed))
    settings.speed = Math.min(1.5, Math.max(0.7, saved.speed))
  return settings
}

/** How much of Pika is on: only what is built in, an AI behind it, or a live conversation. */
export type Mode = "basic" | "smart" | "live"

export const modeOf = (settings: PikaSettings): Mode =>
  settings.live.on
    ? "live"
    : settings.think.some((slot) => slot.on)
      ? "smart"
      : "basic"

/** Moves one service up or down in its list. */
export function move(slots: Slot[], from: number, to: number): Slot[] {
  if (from === to || !slots[from] || to < 0 || to >= slots.length) return slots
  const moved = [...slots]
  moved.splice(to, 0, ...moved.splice(from, 1))
  return moved
}
