/** Days, times and time zones, as the quests need them. Pure. */
import {
  addDays,
  daysBetween,
  isDay,
  longDay,
  shortDay,
} from "@/features/learning/lib/dates"
import { DAY_NAMES } from "../options"

export const isTime = (value: unknown): value is string =>
  typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)

/** 0 is Sunday. */
export const weekdayOf = (day: string) =>
  new Date(`${day}T00:00:00Z`).getUTCDay()

/** "today", "tomorrow", "yesterday", "Friday" or "24 Dec", seen from `today`. */
export function dayName(day: string, today: string) {
  const away = daysBetween(today, day)
  if (away === 0) return "today"
  if (away === 1) return "tomorrow"
  if (away === -1) return "yesterday"
  if (away > 1 && away < 7) return DAY_NAMES[weekdayOf(day)]
  return day.slice(0, 4) === today.slice(0, 4) ? shortDay(day) : longDay(day)
}

export const capital = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1)

const listed = (items: string[]) =>
  items.length < 2
    ? items.join("")
    : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`

/** "every day", "on weekdays", "every Monday and Thursday". */
export function daysName(days: number[]) {
  const has = new Set(days)
  if (has.size === 7) return "every day"
  if (has.size === 5 && !has.has(0) && !has.has(6)) return "on weekdays"
  if (has.size === 2 && has.has(0) && has.has(6)) return "at weekends"
  return `every ${listed([1, 2, 3, 4, 5, 6, 0].filter((day) => has.has(day)).map((day) => DAY_NAMES[day]))}`
}

export { addDays, daysBetween, isDay, listed, longDay, shortDay }
