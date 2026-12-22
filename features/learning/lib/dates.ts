/**
 * Calendar days written as "2026-12-22": what a person means by "today". Arithmetic is done in UTC, so no time zone
 * or daylight saving change can shift a day.
 */

const DAY_MS = 86_400_000

const toTime = (day: string) => Date.parse(`${day}T00:00:00Z`)
const fromTime = (time: number) => new Date(time).toISOString().slice(0, 10)
const pad = (value: number) => String(value).padStart(2, "0")

export function isDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false
  const time = toTime(value)
  // Rejects days that don't exist, like 30 February.
  return !Number.isNaN(time) && fromTime(time) === value
}

export const addDays = (day: string, days: number) =>
  fromTime(toTime(day) + days * DAY_MS)

export const daysBetween = (from: string, to: string) =>
  Math.round((toTime(to) - toTime(from)) / DAY_MS)

/** Today where the code runs: in the browser, the person's own day. */
export const localDay = (date = new Date()) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`

/** Whether `day` can be somebody's "today" right now: time zones differ by less than a day either way. */
export const isPlausibleToday = (
  day: unknown,
  now = new Date()
): day is string =>
  isDay(day) && Math.abs(daysBetween(fromTime(now.getTime()), day)) <= 1

/** The Monday of the day's week. */
export const weekStart = (day: string) =>
  addDays(day, -((new Date(toTime(day)).getUTCDay() + 6) % 7))

const SHORT = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
})
const LONG = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
})

export const shortDay = (day: string) => SHORT.format(toTime(day))
export const longDay = (day: string) => LONG.format(toTime(day))

/** "45 min", "2 h", "3 h 20 min". */
export function duration(minutes: number) {
  const total = Math.max(0, Math.round(minutes))
  const hours = Math.floor(total / 60)
  const rest = total % 60
  if (!hours) return `${rest} min`
  return rest ? `${hours} h ${rest} min` : `${hours} h`
}
