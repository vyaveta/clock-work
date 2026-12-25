/** When someone is reminded, and what of. Pure: the caller has the quests, and sends what comes out of this. */
import {
  dateOf,
  instantOf,
} from "@/features/executions/components/google-calendar/time"
import type { Quest } from "../types"
import { addDays, listed } from "./days"
import type { Streak } from "./game"
import { agenda, isTodo, overdue, type Entry } from "./quest"

export type ReminderTimes = {
  /** The person's time zone, like "Asia/Kolkata". */
  zone: string
  /** When the day's quests are sent. Null: they are not. */
  morning: string | null
  /** When what is left of them is brought up. Null: it isn't. */
  evening: string | null
  /** At the time of a step or a routine that has one. */
  timed: boolean
}

export type Reminder = {
  kind: "morning" | "timed" | "evening"
  /** When it should arrive (ms). */
  at: number
  day: string
  entries: Entry[]
}

const HOUR = 3_600_000
const DAY = 24 * HOUR

/** How long something that wasn't done is brought up again in the morning. */
const REPEATED_DAYS = 3
/** The background can only be asked to come back within a week. For anything later it looks again in between. */
export const FARTHEST_MS = 6 * DAY
/** A reminder that is later than this says nothing any more, like one from before the server was down. */
export const TOO_LATE_MS = 3 * HOUR

const momentOf = (day: string, time: string, zone: string) => {
  const [hour, minute] = time.split(":").map(Number)
  return instantOf(day, hour, minute, 0, zone)
}

const wanted = (quests: Quest[]) =>
  quests.filter(({ remind, status }) => remind && status === "active")

/** The reminders that are due after one moment and up to another, the earliest first. */
export function remindersBetween(
  quests: Quest[],
  { zone, morning, evening, timed }: ReminderTimes,
  after: number,
  until: number
): Reminder[] {
  const some = wanted(quests)
  const reminders: Reminder[] = []
  const add = (
    kind: Reminder["kind"],
    day: string,
    time: string,
    entries: Entry[]
  ) => {
    const at = momentOf(day, time, zone)
    if (entries.length && at > after && at <= until)
      reminders.push({ kind, at, day, entries })
  }
  const last = dateOf(until, zone)
  for (let day = dateOf(after, zone); day <= last; day = addDays(day, 1)) {
    const open = agenda(some, day, day).filter(({ done }) => !done)
    if (morning) {
      const late = overdue(some, day).filter(
        (entry) => entry.day >= addDays(day, -REPEATED_DAYS)
      )
      add("morning", day, morning, [...open, ...late])
    }
    if (evening)
      add(
        "evening",
        day,
        evening,
        open.filter(({ kind }) => kind !== "finish")
      )
    if (timed)
      for (const entry of open)
        if (entry.time) add("timed", day, entry.time, [entry])
  }
  return reminders.sort((a, b) => a.at - b.at)
}

/** Whether anything can still come up: a step with a day, or a routine that isn't over. */
const hasMore = (quests: Quest[], today: string) =>
  wanted(quests).some(
    ({ steps, routine, due }) =>
      steps.some(
        (step) =>
          !step.done && step.due && step.due >= addDays(today, -REPEATED_DAYS)
      ) ||
      (due !== null && due >= today) ||
      (routine !== null && (!routine.until || routine.until >= today))
  )

/** When to look at someone's quests next, or null when there is nothing to remind them of. */
export function nextLook(
  quests: Quest[],
  times: ReminderTimes,
  now: number
): number | null {
  if (!times.morning && !times.evening && !times.timed) return null
  const [first] = remindersBetween(quests, times, now, now + FARTHEST_MS)
  if (first) return first.at
  return hasMore(quests, dateOf(now, times.zone)) ? now + FARTHEST_MS : null
}

const some = (entries: Entry[]) => {
  const names = entries.map(({ title }) => title)
  return names.length > 3
    ? `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`
    : listed(names)
}

const partOf = ({ quest, title }: Entry) =>
  isTodo(quest) || quest.title === title ? "" : quest.title

/** What a reminder says. */
export function reminderText(
  { kind, entries, day }: Reminder,
  streak: Pick<Streak, "current" | "today">
): { title: string; body: string } {
  const [first] = entries
  if (kind === "timed")
    return {
      title: first.title,
      body: [first.time, partOf(first)].filter(Boolean).join(" · "),
    }
  if (kind === "evening")
    return {
      title:
        entries.length === 1
          ? `Left for today: ${first.title}`
          : `${entries.length} things left for today`,
      body:
        streak.current > 1 && !streak.today
          ? `One thing done keeps your ${streak.current} days in a row going.`
          : entries.length === 1
            ? partOf(first)
            : some(entries),
    }
  const today = entries.filter((entry) => entry.day === day)
  if (!today.length)
    return {
      title:
        entries.length === 1
          ? `Still open: ${first.title}`
          : `${entries.length} things are still open`,
      body: "Do it today, or give it another day.",
    }
  if (today.length === 1)
    return {
      title:
        first.kind === "finish"
          ? `Last day for: ${first.title}`
          : `Today: ${first.title}`,
      body: [
        first.time,
        partOf(first),
        entries.length > 1
          ? `${entries.length - 1} still open from before`
          : "",
      ]
        .filter(Boolean)
        .join(" · "),
    }
  return { title: `${today.length} things for today`, body: some(today) }
}

/** Names a reminder, so that it is never sent twice. */
export const reminderKey = ({ kind, day, entries: [first] }: Reminder) =>
  kind === "timed"
    ? `quest:at:${day}:${first.time}:${first.quest.id}:${first.item}`
    : `quest:${kind}:${day}`
