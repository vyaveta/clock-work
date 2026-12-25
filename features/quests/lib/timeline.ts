/** Quests on a line of days: from when to when each one goes, and what is due on it. Pure. */
import { weekStart } from "@/features/learning/lib/dates"
import type { Quest } from "../types"
import { addDays, daysBetween } from "./days"
import { isTodo } from "./quest"

export type Mark = {
  title: string
  time: string | null
  state: "done" | "open" | "late"
  /** The day all of it should be finished by. */
  isEnd: boolean
}

export type Row = {
  quest: Quest
  first: string
  last: string
  /** By day, as there can be more than one thing on it. */
  days: { day: string; marks: Mark[] }[]
}

export type Timeline = { from: string; until: string; rows: Row[] }

/** At least this many weeks are shown, and at most this many. */
const FEWEST_WEEKS = 5
const MOST_WEEKS = 40
/** Something that is late is shown for this long. */
const WEEKS_BACK = 3

function rowOf(quest: Quest, today: string, earliest: string): Row | null {
  const { routine, steps, due, createdAt } = quest
  if (routine)
    return routine.until && routine.until < today
      ? null
      : {
          quest,
          first: routine.from < earliest ? earliest : routine.from,
          last: routine.until ?? "9999",
          days: [],
        }
  const marks = new Map<string, Mark[]>()
  const add = (day: string, mark: Mark) =>
    marks.set(day, [...(marks.get(day) ?? []), mark])
  for (const { title, due, time, done } of steps)
    if (due)
      add(due, {
        title,
        time,
        state: done ? "done" : due < today ? "late" : "open",
        isEnd: false,
      })
  if (due && !isTodo(quest))
    add(due, {
      title: `Finish: ${quest.title}`,
      time: null,
      state: due < today ? "late" : "open",
      isEnd: true,
    })
  const days = [...marks]
    .map(([day, marks]) => ({ day, marks }))
    .filter(({ day }) => day >= earliest)
    .sort((a, b) => a.day.localeCompare(b.day))
  if (!days.length) return null
  const last = days.at(-1)!.day
  const made = createdAt.slice(0, 10)
  const start = made && made < days[0].day ? made : days[0].day
  return {
    quest,
    first: start < earliest ? earliest : start,
    last,
    days,
  }
}

/** The line for everything that is going on. Whole weeks, from the first thing that is still open to the last. */
export function timelineOf(quests: Quest[], today: string): Timeline {
  const earliest = weekStart(addDays(today, -7 * WEEKS_BACK))
  const rows = quests
    .filter(({ status }) => status === "active")
    .flatMap((quest) => rowOf(quest, today, earliest) ?? [])
    .sort(
      (a, b) => a.last.localeCompare(b.last) || a.first.localeCompare(b.first)
    )
  const firstLate = rows
    .flatMap(({ days }) =>
      days.filter(({ marks }) => marks.some(({ state }) => state === "late"))
    )
    .map(({ day }) => day)
    .sort()[0]
  const from = weekStart(firstLate ?? today)
  const goals = rows.filter(({ last }) => last !== "9999")
  const last = goals.at(-1)?.last ?? today
  const shortest = addDays(from, 7 * FEWEST_WEEKS - 1)
  const longest = addDays(from, 7 * MOST_WEEKS - 1)
  const wanted = addDays(weekStart(last), 6)
  const until =
    wanted < shortest ? shortest : wanted > longest ? longest : wanted
  return {
    from,
    until,
    rows: rows
      .filter(({ first }) => first <= until)
      .map((row) => ({
        ...row,
        first: row.first < from ? from : row.first,
        last: row.last > until ? until : row.last,
        days: row.days.filter(({ day }) => day >= from && day <= until),
      })),
  }
}

/** Where a day is on the line: 0 at its beginning and 1 at its end. The middle of the day. */
export const placeOf = (day: string, { from, until }: Timeline) =>
  (daysBetween(from, day) + 0.5) / (daysBetween(from, until) + 1)
