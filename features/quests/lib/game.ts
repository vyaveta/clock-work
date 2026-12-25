/** What makes it a game: levels, the days in a row, and badges. All of it is worked out from what was done. Pure. */
import { AREA_IDS } from "../options"
import type { Board, DayTotal, Deed, Totals } from "../types"
import { addDays, daysBetween } from "./days"

/** What it takes to reach a level: 100, 250, 450, 700 … each one a little further than the last. */
export const xpFor = (level: number) => 25 * (level - 1) * (level + 2)

const TITLES = [
  "Newcomer",
  "Starter",
  "Explorer",
  "Pathfinder",
  "Adventurer",
  "Trailblazer",
  "Challenger",
  "Achiever",
  "Champion",
  "Hero",
  "Legend",
]

export type Level = {
  level: number
  title: string
  /** Earned since this level began, and what lies between it and the next. */
  into: number
  needs: number
}

export function levelOf(xp: number): Level {
  let level = 1
  while (xpFor(level + 1) <= xp) level++
  return {
    level,
    title: TITLES[Math.min(level, TITLES.length) - 1],
    into: xp - xpFor(level),
    needs: xpFor(level + 1) - xpFor(level),
  }
}

export type Streak = { current: number; longest: number; today: boolean }

/** Days in a row with something done. Today only breaks the run once it is over. */
export function streakOf(days: DayTotal[], today: string): Streak {
  const active = new Set(
    days.filter(({ deeds }) => deeds > 0).map(({ day }) => day)
  )
  let current = 0
  for (
    let day = active.has(today) ? today : addDays(today, -1);
    active.has(day);
    day = addDays(day, -1)
  )
    current++
  let longest = 0
  let run = 0
  let previous = ""
  for (const day of [...active].sort()) {
    run = previous && daysBetween(previous, day) === 1 ? run + 1 : 1
    previous = day
    longest = Math.max(longest, run)
  }
  return { current, longest, today: active.has(today) }
}

export type Badge = {
  id: string
  label: string
  about: string
  /** How far it is, up to `of`. */
  have: number
  of: number
}

export const hasBadge = ({ have, of }: Badge) => have >= of

export function badgesOf(totals: Totals, { longest }: Streak): Badge[] {
  const badge = (
    id: string,
    label: string,
    about: string,
    have: number,
    of: number
  ): Badge => ({ id, label, about, have: Math.min(have, of), of })
  const areas = AREA_IDS.filter((area) => totals.areas[area]).length
  return [
    badge("first", "First step", "Do one thing", totals.deeds, 1),
    badge("ten", "Warming up", "Do 10 things", totals.deeds, 10),
    badge("fifty", "In the swing", "Do 50 things", totals.deeds, 50),
    badge("many", "Unstoppable", "Do 250 things", totals.deeds, 250),
    badge("streak3", "On a roll", "3 days in a row", longest, 3),
    badge("streak7", "Full week", "7 days in a row", longest, 7),
    badge("streak30", "Iron will", "30 days in a row", longest, 30),
    badge("quest1", "Quest complete", "Finish a quest", totals.quests, 1),
    badge("quest5", "Collector", "Finish 5 quests", totals.quests, 5),
    badge("quest20", "Life hero", "Finish 20 quests", totals.quests, 20),
    badge("areas", "All-rounder", "Do things in 5 parts of life", areas, 5),
  ]
}

/** The board after something was done or taken back, so that the page doesn't have to wait for the database. */
export function withDeeds(
  board: Board,
  questId: string,
  earned: Deed[],
  taken: string[]
): Board {
  const gone = board.recent.filter(
    ({ quest, item }) => quest === questId && taken.includes(item)
  )
  const days = new Map(board.days.map((day) => [day.day, { ...day }]))
  const totals: Totals = { ...board.totals, areas: { ...board.totals.areas } }
  const count = (deed: Deed, by: 1 | -1) => {
    const isDeed = deed.kind !== "quest"
    const day = days.get(deed.day) ?? { day: deed.day, xp: 0, deeds: 0 }
    day.xp += by * deed.xp
    if (isDeed) day.deeds += by
    days.set(deed.day, day)
    totals.xp += by * deed.xp
    if (isDeed) {
      totals.deeds += by
      totals.areas[deed.area] = (totals.areas[deed.area] ?? 0) + by
    } else totals.quests += by
  }
  for (const deed of gone) count(deed, -1)
  for (const deed of earned) count(deed, 1)
  return {
    ...board,
    days: [...days.values()]
      .filter(({ xp, deeds }) => xp > 0 || deeds > 0)
      .sort((a, b) => a.day.localeCompare(b.day)),
    totals,
    recent: [
      ...[...earned].reverse(),
      ...board.recent.filter((deed) => !gone.includes(deed)),
    ],
  }
}
