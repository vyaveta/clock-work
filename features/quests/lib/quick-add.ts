/**
 * Reads something to do from one line: "call mom tomorrow 5pm", "apply for jobs every weekday at 9". It uses the same
 * patterns as Pika, without an AI. What it understood is shown before anything is saved. Pure.
 */
import { takeDate, takeSchedule } from "@/features/pika/lib/phrases"
import {
  matches,
  rawOf,
  readWords,
  takeOut,
  textOf,
  toNumber,
  trimWords,
  type Word,
} from "@/features/pika/lib/text"
import { DAY_NAMES, LIMITS } from "../options"
import type { QuestDraft } from "../types"
import { areaOf } from "./areas"
import type { Clock } from "./clock"
import { addDays, capital, dayName, daysName, weekdayOf } from "./days"

const DAYS = DAY_NAMES.map((name) => name.toLowerCase())
const WEEKDAY = DAYS.join("|")
const MONTHS =
  "january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec"
/** What can stand before a day. */
const LEAD = "(on|by|before|until|till|due|due on|due by|for|from|starting)?"
const PART = "(in the|at)? (morning|afternoon|evening|night)"

const PARTS: Record<string, string> = {
  morning: "09:00",
  afternoon: "15:00",
  evening: "18:00",
  tonight: "20:00",
  night: "21:00",
}

/** What people say before the thing itself. */
const BEFORE = [
  "hey pika",
  "pika",
  "please",
  "can you",
  "could you",
  "add",
  "add a quest to",
  "add a quest",
  "add a task to",
  "add a task",
  "add a reminder to",
  "add a reminder",
  "add to my list",
  "set a reminder to",
  "set a reminder for",
  "set a reminder",
  "remind me to",
  "remind me about",
  "remind me of",
  "remind me that i have to",
  "remind me that i need to",
  "remind me",
  "dont forget to",
  "do not forget to",
  "dont let me forget to",
  "remember to",
  "i have to",
  "i need to",
  "i want to",
  "i should",
  "i must",
  "i gotta",
  "i got to",
  "ive got to",
  "i have",
  "need to",
  "have to",
  "to",
  "that i",
]
const AFTER = ["please", "on", "at", "by", "for", "to", "thanks", "thank you"]

const REPEATS = new RegExp(
  `(^| )(every|each|daily|everyday|weekly|weekdays|weekends|(${DAYS.map((day) => `${day}s`).join("|")}))( |$)`
)

const pad = (value: number) => String(value).padStart(2, "0")

type Found = { day: string; part?: string; time?: string; rest: Word[] }

const nextWeekday = (today: string, weekday: number, inNextWeek: boolean) => {
  if (inNextWeek) {
    const monday = addDays(today, 7 - ((weekdayOf(today) + 6) % 7))
    return addDays(monday, (weekday + 6) % 7)
  }
  return addDays(today, (weekday - weekdayOf(today) + 7) % 7 || 7)
}

/** "15th" is 15 to the patterns. */
const plainNumbers = (words: Word[]) =>
  words.map((word) =>
    /^\d{1,2}(st|nd|rd|th)$/.test(word.text)
      ? { ...word, text: word.text.replace(/\D+$/, "") }
      : word
  )

/** A day of the month that isn't over yet: this month's, or the next one that has it. */
function dayOfMonth(date: number, today: string): string | null {
  const [year, month] = today.split("-").map(Number)
  for (let ahead = 0; ahead < 12; ahead++) {
    const at = new Date(Date.UTC(year, month - 1 + ahead, date))
    const day = at.toISOString().slice(0, 10)
    if (at.getUTCDate() === date && day >= today) return day
  }
  return null
}

/** The one day that is named, and what is left without it. */
function takeDay(words: Word[], { today, time }: Clock): Found | null {
  const iso = words.findIndex(({ text }) => /^\d{4}-\d{2}-\d{2}$/.test(text))
  if (iso >= 0)
    return {
      day: words[iso].text,
      rest: trimWords(
        [...words.slice(0, iso), ...words.slice(iso + 1)],
        [],
        ["on", "by"]
      ),
    }

  const hours = takeOut(words, "in {n#} (hours|hour|minutes|minute)")
  const amount = toNumber(hours?.slots.n)
  if (hours && amount) {
    const [hour, minute] = time.split(":").map(Number)
    const ahead = textOf(hours.taken).includes("hour") ? amount * 60 : amount
    const at = hour * 60 + minute + Math.round(ahead)
    return {
      day: addDays(today, Math.floor(at / 1440)),
      time: `${pad(Math.floor(at / 60) % 24)}:${pad(at % 60)}`,
      rest: hours.rest,
    }
  }

  const near = takeOut(
    words,
    `${LEAD} (the)? day after tomorrow ${PART}`,
    `${LEAD} (the)? day after tomorrow`,
    `${LEAD} tomorrow ${PART}`,
    `${LEAD} tomorrow`,
    `${LEAD} (today|tonight)`,
    "(this|later this) (morning|afternoon|evening)"
  )
  if (near) {
    const said = textOf(near.taken)
    return {
      day: addDays(
        today,
        /day after/.test(said) ? 2 : /tomorrow/.test(said) ? 1 : 0
      ),
      part: Object.keys(PARTS).find((name) => said.endsWith(name)),
      rest: near.rest,
    }
  }

  const weekday = takeOut(
    words,
    `${LEAD} (next|this|the coming|coming)? (${WEEKDAY}) ${PART}`,
    `${LEAD} (next|this|the coming|coming)? (${WEEKDAY})`
  )
  if (weekday) {
    const said = textOf(weekday.taken)
    const wanted = DAYS.findIndex((day) => said.includes(day))
    return {
      day:
        /\bthis\b/.test(said) && wanted === weekdayOf(today)
          ? today
          : nextWeekday(today, wanted, /\bnext\b/.test(said)),
      part: Object.keys(PARTS).find((name) => said.endsWith(name)),
      rest: weekday.rest,
    }
  }

  const soon = takeOut(
    words,
    `${LEAD} next weekend`,
    "(this|at the|on the|over the|the)? weekend",
    `${LEAD} (the)? end of (the|this)? week`,
    `${LEAD} next week`,
    `${LEAD} (the)? end of (the|this)? month`,
    `${LEAD} next month`
  )
  if (soon) {
    const said = textOf(soon.taken)
    const [year, month] = today.split("-").map(Number)
    const first = (ahead: number) =>
      new Date(Date.UTC(year, month - 1 + ahead, 1)).toISOString().slice(0, 10)
    const day = /next weekend/.test(said)
      ? nextWeekday(today, 6, true)
      : /weekend/.test(said)
        ? [0, 6].includes(weekdayOf(today))
          ? today
          : nextWeekday(today, 6, false)
        : /end of .*week/.test(said)
          ? weekdayOf(today) === 5
            ? today
            : nextWeekday(today, 5, false)
          : /next week/.test(said)
            ? nextWeekday(today, 1, true)
            : /end of/.test(said)
              ? addDays(first(1), -1)
              : first(1)
    return { day, rest: soon.rest }
  }

  // "on 15 January" is read like "by 15 January".
  const numbers = plainNumbers(words)
  const dated = takeOut(
    numbers,
    `${LEAD} (the)? {d#} (of)? (${MONTHS}) {y#}?`,
    `${LEAD} (the)? (${MONTHS}) (the)? {d#} {y#}?`
  )
  if (dated && /\d/.test(textOf(dated.taken))) {
    const read = takeDate(
      readWords(
        `by ${textOf(dated.taken).replace(new RegExp(`^(${LEAD.slice(1, -2)}) `), "")}`
      ),
      addDays(today, -1)
    )
    if (read) return { day: read.value, rest: dated.rest }
  }
  const ofMonth = takeOut(numbers, "(on|by|before|until|till|due) the {d#}")
  const date = toNumber(ofMonth?.slots.d)
  const day = date && date <= 31 ? dayOfMonth(date, today) : null
  if (ofMonth && day) return { day, rest: ofMonth.rest }

  const ahead = takeOut(words, "in {n#} (days|day|weeks|week|months|month)")
  const read = ahead && takeDate(ahead.taken, today)
  return ahead && read ? { day: read.value, rest: ahead.rest } : null
}

/** "About 20 pages" is how many, and not when. */
const notATime = (words: Word[]) =>
  words.map((word, index) => {
    const after = words[index + 2]?.text ?? ""
    return /^(about|around)$/.test(word.text) &&
      /^\d+$/.test(words[index + 1]?.text ?? "") &&
      /^\p{L}{3,}$/u.test(after) &&
      !/^(oclock|today|tomorrow|tonight|every|each|daily)$/.test(after)
      ? { ...word, text: `${word.text}…` }
      : word
  })

/** The thing itself, as it was written. */
function titleOf(words: Word[]) {
  const title = capital(rawOf(trimWords(words, BEFORE, AFTER)))
  return title.length > LIMITS.title
    ? `${title.slice(0, LIMITS.title - 1).trimEnd()}…`
    : title
}

/** Something to do, or something that comes round. Null when there is nothing in it but a time. */
export function readQuickAdd(text: string, clock: Clock): QuestDraft | null {
  const words = notATime(readWords(text.slice(0, 500)))
  if (!words.length) return null
  const base = {
    why: "",
    effort: "easy" as const,
    remind: true,
    link: null,
    due: null,
  }

  if (REPEATS.test(textOf(words))) {
    // "Mondays" is every Monday.
    const every = words.flatMap((word, index): Word[] =>
      DAYS.includes(word.text.replace(/s$/, "")) &&
      word.text.endsWith("s") &&
      !/^(every|each|on|and|,)$/.test(words[index - 1]?.text ?? "")
        ? [{ raw: "every", text: "every" }, word]
        : [word]
    )
    const read = takeSchedule(every)
    const title = read ? titleOf(read.rest) : ""
    if (read && title) {
      const { daysOfWeek, times } = read.value
      const said = textOf(words)
      const hasTime =
        /\d(:\d\d)?\s?(am|pm)?\b|noon|midday|midnight|morning|afternoon|evening|night/.test(
          said.replace(textOf(readWords(title)), "")
        )
      return {
        ...base,
        title,
        area: areaOf(title),
        kind: "routine",
        steps: [],
        routine: {
          days: daysOfWeek.length ? daysOfWeek : [0, 1, 2, 3, 4, 5, 6],
          time: hasTime ? times[0] : null,
          minutes: null,
          until: null,
        },
      }
    }
  }

  const found = takeDay(words, clock)
  const at = takeSchedule(found?.rest ?? words)
  const rest = at?.rest ?? found?.rest ?? words
  const time =
    found?.time ??
    at?.value.times[0] ??
    (found?.part ? PARTS[found.part] : null)
  const title = titleOf(rest)
  if (!title) return null
  const { today } = clock
  // Only a time was given: the next time a clock shows it.
  const due =
    found?.day ??
    (time ? (time > clock.time ? today : addDays(today, 1)) : null)
  return {
    ...base,
    title,
    area: areaOf(title),
    kind: "goal",
    steps: [{ title, due, time, minutes: null }],
    routine: null,
  }
}

/** The same where what and when were told apart, as an AI does: "Zahnarzt anrufen" and "2027-01-08 10:00". */
export function readQuest(
  { what, when }: { what: string; when?: string },
  clock: Clock
): QuestDraft | null {
  if (!when) return readQuickAdd(what, clock)
  const draft = readQuickAdd(`it ${when}`, clock)
  const title = titleOf(readWords(what))
  // Not a day it knows, so nothing of it may get lost.
  if (!draft || !title || !matches(readWords(draft.title), "it"))
    return readQuickAdd(`${what} ${when}`, clock)
  return {
    ...draft,
    title,
    area: areaOf(title),
    steps: draft.steps.map((step) => ({ ...step, title })),
  }
}

/** Whether something is only about a day or a time, as in "tomorrow at 5": an answer to "When?". */
export function readWhen(
  text: string,
  clock: Clock
): { due: string; time: string | null } | null {
  const draft = readQuickAdd(`it ${text}`, clock)
  const step = draft?.kind === "goal" ? draft.steps[0] : null
  return step?.due && matches(readWords(step.title), "it")
    ? { due: step.due, time: step.time }
    : null
}

export const NO_DAY = "no day yet"

/** "tomorrow, 17:00", "on weekdays, 09:00", or "no day yet". */
export function whenOf(
  {
    kind,
    steps,
    routine,
    due,
  }: Pick<QuestDraft, "kind" | "steps" | "routine" | "due">,
  today: string
): string {
  if (kind === "routine" && routine)
    return [daysName(routine.days), routine.time].filter(Boolean).join(", ")
  const [first] = steps
  if (steps.length > 1)
    return [`${steps.length} steps`, due ? `until ${dayName(due, today)}` : ""]
      .filter(Boolean)
      .join(", ")
  const day = first?.due ?? due
  return day
    ? [dayName(day, today), first?.time].filter(Boolean).join(", ")
    : NO_DAY
}
