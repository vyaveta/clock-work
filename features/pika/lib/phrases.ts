/** Lengths of time, days of the week, times of day and dates, read from ordinary words. */
import type { DelayData } from "@/features/executions/components/delay/config"
import type { SchedulerConfig } from "@/features/triggers/scheduler-trigger/schedule-utils"
import {
  COMMA,
  matches,
  readWords,
  takeOut,
  textOf,
  toNumber,
  type Word,
} from "./text"

/** What was read, and the words that are left without it. */
export type Read<T> = { value: T; rest: Word[] } | null

const UNITS = {
  second: { unit: "seconds", smaller: null },
  minute: { unit: "minutes", smaller: { unit: "seconds", count: 60 } },
  hour: { unit: "hours", smaller: { unit: "minutes", count: 60 } },
  day: { unit: "days", smaller: { unit: "hours", count: 24 } },
  week: { unit: "days", smaller: null },
} as const

/** "10 minutes", "half an hour", "wait for 2 days". */
export function takeWait(words: Word[]): Read<DelayData> {
  const found = takeOut(
    words,
    "{n#} (seconds|second|minutes|minute|hours|hour|days|day|weeks|week)"
  )
  const amount = toNumber(found?.slots.n)
  if (!found || !amount) return null
  const name = found.taken.at(-1)!.text.replace(/s$/, "") as keyof typeof UNITS
  const { unit, smaller } = UNITS[name]
  const whole = name === "week" ? amount * 7 : amount
  const value: DelayData = Number.isInteger(whole)
    ? { amount: whole, unit }
    : smaller
      ? { amount: Math.round(whole * smaller.count), unit: smaller.unit }
      : { amount: Math.max(1, Math.round(whole)), unit }
  return { value, rest: found.rest }
}

const DAYS = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
]
const dayOf = (word: Word | undefined) =>
  DAYS.indexOf(word?.text.replace(/s$/, "") ?? "")

const PARTS = new Map([
  ["morning", "09:00"],
  ["afternoon", "15:00"],
  ["evening", "18:00"],
  ["night", "21:00"],
])

const clock = (hour: number, minute = 0) =>
  `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`

const CLOCK = /^(\d{1,2})(?:[:.](\d{2}))?(am|pm|a\.m|p\.m)?$/

/** `half`: whether it was said to be before or after noon. */
type Time = { hour: number; minute: number; half: boolean }

/** Takes out every time of day: "at 9", "9:30pm", "at 8 in the evening", "at noon and 18:00". */
function takeTimes(words: Word[]) {
  const times: Time[] = []
  const rest: Word[] = []
  for (let index = 0; index < words.length; index++) {
    const { text } = words[index]
    const after = textOf(words.slice(index + 1, index + 4))
    const said = /^(am|a\.m)\b|^in the morning/.test(after)
      ? "a"
      : /^(pm|p\.m)\b|^in the (afternoon|evening)|^at night/.test(after)
        ? "p"
        : ""
    const lead = rest.at(-1)?.text ?? ""
    const led = /^(at|around|about|by)$/.test(lead)
    const listed = times.length > 0 && (lead === "and" || lead === COMMA)
    const parts = CLOCK.exec(text)
    let time: Time | null = null

    if (/^(noon|midday|midnight)$/.test(text))
      time = { hour: text === "midnight" ? 0 : 12, minute: 0, half: true }
    else if (
      parts &&
      // A bare number is only a time after "at", or beside another time.
      (led ||
        listed ||
        said ||
        parts[2] ||
        parts[3] ||
        after.startsWith("oclock"))
    ) {
      const half = parts[3]?.[0] ?? said
      const hour = Number(parts[1])
      const minute = Number(parts[2] ?? 0)
      if (hour < 24 && minute < 60)
        time = {
          hour:
            half === "p" && hour < 12
              ? hour + 12
              : half === "a" && hour === 12
                ? 0
                : hour,
          minute,
          half: Boolean(half),
        }
    }

    if (!time) {
      rest.push(words[index])
      continue
    }
    times.push(time)
    if (led || listed) rest.pop()
    if (after.startsWith("oclock")) index++
    if (said && !parts?.[3])
      index += /^in the/.test(after) ? 3 : /^at night/.test(after) ? 2 : 1
  }
  return { times, rest }
}

/** The times in order. "Every evening at 8" is 20:00, and "every night at 12" is midnight. */
const inOrder = (times: Time[], part = "") => [
  ...new Set(
    times
      .map(({ hour, minute, half }) => {
        if (half || !part || part === "morning") return clock(hour, minute)
        if (hour === 12 && part === "night") return clock(0, minute)
        return clock(hour < 12 ? hour + 12 : hour, minute)
      })
      .sort()
  ),
]

export type Timetable = Pick<SchedulerConfig, "repeat" | "daysOfWeek" | "times">

/** "every weekday at 9", "daily at 18:30", "each monday and friday morning", "every 2 hours". */
export function takeSchedule(words: Word[]): Read<Timetable> {
  const hourly = takeOut(
    words,
    "(every|each) {n#}? (hours|hour)",
    "(hourly|once an hour)"
  )
  if (hourly) {
    const step = Math.max(1, Math.round(toNumber(hourly.slots.n) ?? 1))
    const times: string[] = []
    for (let hour = 0; hour < 24; hour += step) times.push(clock(hour))
    return {
      value: { repeat: "daily", daysOfWeek: [], times },
      rest: hourly.rest,
    }
  }

  const at = takeTimes(words)
  let days: number[] = []
  let part = ""
  let { rest } = at
  // "every monday, wednesday and friday morning"
  const start = rest.findIndex(
    (word, index) =>
      dayOf(word) >= 0 &&
      (index === 0 || /^(every|each|on)$/.test(rest[index - 1].text))
  )
  if (start >= 0) {
    let end = start
    for (;;) {
      if (dayOf(rest[end]) >= 0) days.push(dayOf(rest[end++]))
      else if (
        /^(and|,)$/.test(rest[end]?.text ?? "") &&
        dayOf(rest[end + 1]) >= 0
      )
        end++
      else break
    }
    if (PARTS.has(rest[end]?.text ?? "")) part = rest[end++].text
    rest = [...rest.slice(0, Math.max(0, start - 1)), ...rest.slice(end)]
  } else {
    const found = takeOut(
      rest,
      "(every|each|in the|at) (morning|afternoon|evening|night)",
      "(every|each|on|on every)? (weekdays|weekday|working day|work day)",
      "(every|each|on|on every)? (weekends|weekend)",
      "(every day|everyday|each day|daily|once a day|every single day)",
      "(every week|each week|weekly|once a week)"
    )
    if (!found)
      // Only a time was given: every day at that time.
      return at.times.length
        ? {
            value: {
              repeat: "daily",
              daysOfWeek: [],
              times: inOrder(at.times),
            },
            rest,
          }
        : null
    const said = textOf(found.taken)
    part = [...PARTS.keys()].find((name) => said.endsWith(name)) ?? ""
    if (/week ?day|work/.test(said)) days = [1, 2, 3, 4, 5]
    else if (/weekend/.test(said)) days = [0, 6]
    else if (/week/.test(said)) days = [1]
    rest = found.rest
  }

  return {
    value: {
      repeat: days.length ? "weekly" : "daily",
      daysOfWeek: [...new Set(days)].sort((a, b) => a - b),
      times: at.times.length
        ? inOrder(at.times, part)
        : [PARTS.get(part) ?? "09:00"],
    },
    rest,
  }
}

const readAll =
  <T>(take: (words: Word[]) => Read<T>) =>
  (phrase: string | undefined) =>
    phrase ? (take(readWords(phrase))?.value ?? null) : null

export const parseWait = readAll(takeWait)
export const parseSchedule = readAll(takeSchedule)

/** "5 hours a week", "30 minutes a day", "an hour daily", as hours a week. */
export function takeWeeklyHours(words: Word[]): Read<number> {
  const found = takeOut(
    words,
    "(for|about|around|at)? {n#} (hours|hour|minutes|minute) (a|per|each|every|in a) (week|day|weekday)",
    "(for|about|around|at)? {n#} (hours|hour|minutes|minute) (weekly|daily)",
    "(every|each) (week|day|weekday) (for)? (about|around)? {n#} (hours|hour|minutes|minute)",
    "(weekly|daily) (for)? (about|around)? {n#} (hours|hour|minutes|minute)",
    "{n#} (hours|hour) (of study|of learning)? (a|per|each|every) (week|day)"
  )
  const amount = toNumber(found?.slots.n)
  if (!found || !amount) return null
  const said = textOf(found.taken)
  const hours = /minute/.test(said) ? amount / 60 : amount
  const times = /weekday/.test(said) ? 5 : /day|daily/.test(said) ? 7 : 1
  // The form takes half hours.
  const value = Math.min(80, Math.max(0.5, Math.round(hours * times * 2) / 2))
  return { value, rest: found.rest }
}

const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
]
const MONTH = MONTHS.flatMap((name) => [name, name.slice(0, 3)])
  .concat("sept")
  .join("|")

const monthOf = (text: string) =>
  MONTHS.findIndex((name) => name.startsWith(text.slice(0, 3)))

const iso = (year: number, month: number, day: number) =>
  new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10)

const lastDay = (year: number, month: number) =>
  new Date(Date.UTC(year, month + 1, 0)).getUTCDate()

/** "in 3 months", "by the end of March", "before 15 June 2027", as a date after `today` (yyyy-mm-dd). */
export function takeDate(words: Word[], today: string): Read<string> {
  const [year, month, day] = today.split("-").map(Number)

  const span = takeOut(
    words,
    "(and)? (finish|finish it|finished|finishing|be done|be ready|done|complete it)? (in|within|over|for|over the next|in the next|for the next) {n#} (days|day|weeks|week|months|month|years|year)"
  )
  const count = toNumber(span?.slots.n)
  if (span && count) {
    const unit = span.taken.at(-1)!.text.replace(/s$/, "")
    const value =
      unit === "day" || unit === "week"
        ? iso(
            year,
            month - 1,
            day + Math.round(count * (unit === "week" ? 7 : 1))
          )
        : addMonths(
            year,
            month - 1,
            day,
            Math.round(count * (unit === "year" ? 12 : 1))
          )
    return { value, rest: span.rest }
  }

  const BY =
    "(and)? (finish by|finish it by|finished by|done by|be done by|be ready by|complete it by|by|before|until|till|finishing by)"
  const found = takeOut(
    words,
    `${BY} (the)? (end of|the end of)? (next week|next month|this month|the month|this year|the year|next year)`,
    `${BY} {d#} (of)? (${MONTH}) {y#}?`,
    `${BY} (the)? (end of|the end of)? (${MONTH}) {d#} {y#}?`,
    `${BY} (the)? (end of|the end of)? (${MONTH})`,
    // "Finishing in June" is some time that month: its last day.
    `(and)? (finish|finish it|finishing|finished|done|be done|be ready|ready) in {end}? (${MONTH})`
  )
  // Said the other way round: "by 15th june", "by june 1st".
  const spoken = found ?? takeOrdinal(words, BY)
  if (!spoken) return null
  const said = textOf(spoken.taken)
  const end = said.includes("end of") || / in \S+$/.test(said)

  if (/next week/.test(said))
    return { value: iso(year, month - 1, day + 7), rest: spoken.rest }
  if (/next month/.test(said)) {
    const at = new Date(Date.UTC(year, month, 1))
    const [y, m] = [at.getUTCFullYear(), at.getUTCMonth()]
    return {
      value: iso(y, m, end ? lastDay(y, m) : Math.min(day, lastDay(y, m))),
      rest: spoken.rest,
    }
  }
  if (/(this|the) month/.test(said))
    return {
      value: iso(year, month - 1, lastDay(year, month - 1)),
      rest: spoken.rest,
    }
  if (/(this|the) year/.test(said))
    return { value: iso(year, 11, 31), rest: spoken.rest }
  if (/next year/.test(said))
    return {
      value: end ? iso(year + 1, 11, 31) : iso(year + 1, 0, 1),
      rest: spoken.rest,
    }

  const name = spoken.taken.find((word) =>
    new RegExp(`^(?:${MONTH})$`).test(word.text)
  )
  if (!name) return null
  const wanted = monthOf(name.text)
  const numbers = spoken.taken
    .map((word) => Number(word.text.replace(/(st|nd|rd|th)$/, "")))
    .filter((value) => Number.isInteger(value) && value > 0)
  const date = numbers.find((value) => value <= 31)
  let inYear = numbers.find((value) => value >= year && value < year + 100)
  inYear ??=
    wanted < month - 1 || (wanted === month - 1 && (date ?? 31) < day)
      ? year + 1
      : year
  // "By March" is by the time it starts; "by the end of March" is its last day.
  const on = date ?? (end ? lastDay(inYear, wanted) : 1)
  const value = iso(inYear, wanted, Math.min(on, lastDay(inYear, wanted)))
  return value > today ? { value, rest: spoken.rest } : null
}

function addMonths(year: number, month: number, day: number, count: number) {
  const first = new Date(Date.UTC(year, month + count, 1))
  const [y, m] = [first.getUTCFullYear(), first.getUTCMonth()]
  return iso(y, m, Math.min(day, lastDay(y, m)))
}

function takeOrdinal(words: Word[], by: string) {
  const ordinals = words.map((word) =>
    /^\d{1,2}(st|nd|rd|th)$/.test(word.text)
      ? { ...word, text: word.text.replace(/\D+$/, "") }
      : word
  )
  if (ordinals.every((word, index) => word === words[index])) return null
  return takeOut(
    ordinals,
    `${by} (the)? {d#} (of)? (${MONTH}) {y#}?`,
    `${by} (${MONTH}) (the)? {d#} {y#}?`
  )
}

/** Whether all of it is one length of time, as an answer to "how long?". */
export const isWait = (words: Word[]) =>
  Boolean(
    matches(
      words,
      "(for)? {n#} (seconds|second|minutes|minute|hours|hour|days|day|weeks|week)"
    )
  )
