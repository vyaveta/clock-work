/** What of a quest belongs in a calendar: for Google Calendar, and as a file for any other. Pure. */
import { escapeText, fold } from "@/features/learning/lib/ics"
import { QUESTS_PAGE } from "../options"
import type { Quest } from "../types"
import { addDays } from "./days"
import { comesRound, isTodo } from "./quest"

/** How long something takes when nobody said. */
const USUAL_MINUTES = 30

export type CalendarEntry = {
  /** A step, "routine" or "finish". */
  item: string
  title: string
  about: string
  day: string
  /** Null: the whole day. */
  time: string | null
  minutes: number
  repeats: { days: number[]; until: string | null } | null
}

const partOf = (quest: Quest, index: number) =>
  isTodo(quest)
    ? quest.why
    : [
        `Step ${index + 1} of ${quest.steps.length} of your quest “${quest.title}”.`,
        quest.why,
      ]
        .filter(Boolean)
        .join("\n")

/** Whether what went wrong is solved by connecting Google once more. */
export const asksToConnect = (problem: string) =>
  /connect google/i.test(problem)

/** The first day a routine comes round, within two weeks of its start. */
function firstRound(quest: Quest): string | null {
  const { from } = quest.routine!
  for (let ahead = 0; ahead < 14; ahead++)
    if (comesRound(quest, addDays(from, ahead))) return addDays(from, ahead)
  return null
}

export function calendarEntries(quest: Quest): CalendarEntry[] {
  // What is paused stays out of the way, but for what was done already.
  const isPaused = quest.status === "paused"
  if (quest.routine) {
    const { days, time, minutes, until } = quest.routine
    const day = firstRound(quest)
    return day && !isPaused
      ? [
          {
            item: "routine",
            title: quest.title,
            about: quest.why,
            day,
            time,
            minutes: minutes ?? USUAL_MINUTES,
            repeats: { days, until },
          },
        ]
      : []
  }
  const entries = quest.steps.flatMap((step, index): CalendarEntry[] =>
    step.due && (step.done || !isPaused)
      ? [
          {
            item: step.id,
            title: `${step.done ? "✓ " : ""}${step.title}`,
            about: partOf(quest, index),
            day: step.due,
            time: step.time,
            minutes: step.minutes ?? USUAL_MINUTES,
            repeats: null,
          },
        ]
      : []
  )
  // The last day of all goes without saying when a step is due then.
  if (
    quest.due &&
    !isPaused &&
    !quest.steps.some(({ due }) => due === quest.due)
  )
    entries.push({
      item: "finish",
      title: `${quest.status === "done" ? "✓ " : ""}Finish: ${quest.title}`,
      about: quest.why,
      day: quest.due,
      time: null,
      minutes: USUAL_MINUTES,
      repeats: null,
    })
  return entries
}

const BYDAY = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"]
const compact = (day: string) => day.replaceAll("-", "")

/** How a routine repeats, in the words calendars use. A last day needs a time in UTC when the entry has one. */
export function repeatRule({ repeats, time }: CalendarEntry): string | null {
  if (!repeats) return null
  const until = repeats.until
    ? `;UNTIL=${compact(repeats.until)}${time ? "T235959Z" : ""}`
    : ""
  return repeats.days.length === 7
    ? `RRULE:FREQ=DAILY${until}`
    : `RRULE:FREQ=WEEKLY;BYDAY=${repeats.days.map((day) => BYDAY[day]).join(",")}${until}`
}

/** All of these quests as a calendar file. Times are "floating": the same clock time wherever the calendar is. */
export function questCalendar(quests: Quest[], site = "", now = new Date()) {
  const stamp = now.toISOString().replace(/[-:]|\.\d{3}/g, "")
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Clock Work//Life Quests//EN",
    "CALSCALE:GREGORIAN",
  ]
  for (const quest of quests)
    for (const entry of calendarEntries(quest)) {
      const { item, title, about, day, time, minutes } = entry
      const rule = repeatRule(entry)
      const page = site ? `${site}${QUESTS_PAGE}?quest=${quest.id}` : ""
      const text = [about, page].filter(Boolean).join("\n\n")
      lines.push(
        "BEGIN:VEVENT",
        `UID:quest-${quest.id}-${item}@clock-work`,
        `DTSTAMP:${stamp}`,
        ...(time
          ? [
              `DTSTART:${compact(day)}T${time.replace(":", "")}00`,
              `DURATION:PT${minutes}M`,
            ]
          : [
              `DTSTART;VALUE=DATE:${compact(day)}`,
              `DTEND;VALUE=DATE:${compact(addDays(day, 1))}`,
            ]),
        // Without a time zone of its own, the last day has none either.
        ...(rule ? [rule.replace("T235959Z", "T235959")] : []),
        `SUMMARY:${escapeText(title)}`,
        ...(text ? [`DESCRIPTION:${escapeText(text)}`] : []),
        ...(time
          ? [
              "BEGIN:VALARM",
              "ACTION:DISPLAY",
              "TRIGGER:-PT10M",
              `DESCRIPTION:${escapeText(title)}`,
              "END:VALARM",
            ]
          : []),
        "END:VEVENT"
      )
    }
  lines.push("END:VCALENDAR")
  return `${lines.map(fold).join("\r\n")}\r\n`
}
