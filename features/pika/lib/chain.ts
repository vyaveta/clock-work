/**
 * Falling through to the next service. Each list is tried from the top: a service that has run out, or whose key was
 * refused, rests until it could work again, and the one below it takes over in the meantime.
 */
import { serviceFor, type Job, type Service, type ServiceId } from "../services"
import type { Slot } from "../settings"

export type Reason =
  /** The free allowance is used up. */
  | "quota"
  /** The key was refused, or can't be read. */
  | "key"
  /** Something about it has to be changed first: a voice that is gone, terms to accept, billing to turn on. */
  | "setup"
  /** Too many requests in a moment, or the service is down. */
  | "busy"
  /** It could not take this one request. Another may be fine, so it doesn't rest. */
  | "refused"
  /** This browser can't do it. */
  | "unsupported"
  /** Something the person has to allow, like the microphone. */
  | "blocked"

export type Failure = {
  reason: Reason
  /** For the person, in plain words. */
  message: string
  /** When it could work again, as an ISO date. */
  retryAt?: string
}

/** Thrown by whatever does one job for Pika. */
export class ServiceError extends Error {
  constructor(readonly failure: Failure) {
    super(failure.message)
    this.name = "ServiceError"
  }
}

export const fail = (reason: Reason, message: string, retryAt?: Date) =>
  new ServiceError({ reason, message, retryAt: retryAt?.toISOString() })

const MINUTE = 60_000

/** How long a service is passed over after a failure, or null when it can be tried again at once. */
export function restFor(failure: Failure, now = new Date()): Date | null {
  const until = failure.retryAt ? new Date(failure.retryAt) : null
  if (until && until > now) return until
  switch (failure.reason) {
    case "quota":
      return new Date(now.getTime() + 60 * MINUTE)
    // Until the key or the setting is changed, which ends the rest early.
    case "key":
    case "setup":
      return new Date(now.getTime() + 24 * 60 * MINUTE)
    case "busy":
      return new Date(now.getTime() + MINUTE)
    default:
      return null
  }
}

const offsetIn = (zone: string, at: Date) => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(at)
  const get = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value)
  const local = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour"),
    get("minute"),
    get("second")
  )
  return local - Math.floor(at.getTime() / 1000) * 1000
}

const GOOGLE_ZONE = "America/Los_Angeles"

/** Google counts days, and billing months, from midnight in California. */
export function nextPacificDay(now = new Date()): Date {
  const local = new Date(now.getTime() + offsetIn(GOOGLE_ZONE, now))
  const midnight = Date.UTC(
    local.getUTCFullYear(),
    local.getUTCMonth(),
    local.getUTCDate() + 1
  )
  // The offset at that midnight, which differs from now's when the clocks change in between.
  const guess = new Date(midnight - offsetIn(GOOGLE_ZONE, now))
  return new Date(midnight - offsetIn(GOOGLE_ZONE, guess))
}

/** "2026-12", as Google bills it. */
export const pacificMonth = (now = new Date()) =>
  new Date(now.getTime() + offsetIn(GOOGLE_ZONE, now)).toISOString().slice(0, 7)

export function nextPacificMonth(now = new Date()): Date {
  const [year, month] = pacificMonth(now).split("-").map(Number)
  const first = Date.UTC(year, month, 1)
  const guess = new Date(first - offsetIn(GOOGLE_ZONE, now))
  return new Date(first - offsetIn(GOOGLE_ZONE, guess))
}

/** What is known about a service: a saved key for it, and whether it is resting. */
export type Status = {
  job: Job
  service: ServiceId
  credentialId: string | null
  restingUntil: string | null
  reason: Reason | null
  /** Characters spoken this month, for the one that charges after its free allowance. */
  characters?: number
}

export type SavedKey = {
  id: string
  name: string
  type: string
  hint: string
}

/** The key a slot uses: the one picked, else the newest for that service. Null when there is none. */
export function keyFor(job: Job, slot: Slot, keys: SavedKey[]) {
  const type = serviceFor(job, slot.service)?.credential
  if (!type) return null
  const fitting = keys.filter((key) => key.type === type)
  return (
    fitting.find((key) => key.id === slot.credentialId) ?? fitting[0] ?? null
  )
}

export type Link = {
  slot: Slot
  service: Service
  key: SavedKey | null
  /** Null: it can be used now. */
  problem:
    | null
    | { kind: "no key" }
    | { kind: "resting"; until: Date; reason: Reason }
}

type Known = { keys: SavedKey[]; statuses: Status[]; now?: Date }

/** A service with its key, and what stands in its way. Null when the app no longer has it. */
export function linkFor(
  job: Job,
  slot: Slot,
  { keys, statuses, now = new Date() }: Known
): Link | null {
  const service = serviceFor(job, slot.service)
  if (!service) return null
  const key = keyFor(job, slot, keys)
  if (service.credential && !key)
    return { slot, service, key, problem: { kind: "no key" } }
  const status = statuses.find(
    (item) =>
      item.job === job &&
      item.service === slot.service &&
      // A rest belongs to a key: another one starts afresh.
      item.credentialId === (key?.id ?? null)
  )
  const until = status?.restingUntil ? new Date(status.restingUntil) : null
  return {
    slot,
    service,
    key,
    problem:
      until && until > now
        ? { kind: "resting", until, reason: status?.reason ?? "busy" }
        : null,
  }
}

/** Every service that is turned on, in order. */
export const chainFor = (job: Job, slots: Slot[], known: Known): Link[] =>
  slots.flatMap((slot) => {
    const link = slot.on ? linkFor(job, slot, known) : null
    return link ? [link] : []
  })

/** Why a service rests, before when it is back. */
export const REST_WHY: Partial<Record<Reason, string>> = {
  quota: "Ran out",
  key: "Its key was refused",
  setup: "Needs a look at its settings",
  busy: "Didn't answer",
}

/** "in 5 minutes", "at 13:30", "tomorrow at 08:00", "on 1 January". */
export function whenBack(until: Date, now = new Date()): string {
  const minutes = Math.ceil((until.getTime() - now.getTime()) / MINUTE)
  if (minutes <= 1) return "in a minute"
  if (minutes < 60) return `in ${minutes} minutes`
  const time = until.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  })
  const day = (date: Date) => date.toDateString()
  if (day(until) === day(now)) return `at ${time}`
  const tomorrow = new Date(now)
  tomorrow.setDate(now.getDate() + 1)
  if (day(until) === day(tomorrow)) return `tomorrow at ${time}`
  return `on ${until.toLocaleDateString([], { day: "numeric", month: "long" })}`
}

const WHY: Record<Reason, string> = {
  quota: "has run out for now",
  key: "didn't accept its key",
  setup: "needs a look at its settings",
  busy: "isn't answering right now",
  refused: "couldn't take that",
  unsupported: "doesn't work in this browser",
  blocked: "isn't allowed to run",
}

/** "Gemini has run out for now, so I switched to Groq." */
export const switchedText = (
  from: string,
  reason: Reason,
  to: string | null
) =>
  to
    ? `${from} ${WHY[reason]}, so I switched to ${to}.`
    : `${from} ${WHY[reason]}.`

/** What went wrong, for anything that was thrown. */
export const failureOf = (error: unknown): Failure =>
  error instanceof ServiceError
    ? error.failure
    : { reason: "busy", message: "Something went wrong. Try again." }
