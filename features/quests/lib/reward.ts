/** What something that was done brought: points, and now and then a finished quest, a level or a badge. Pure. */
import type { Board, Deed, Quest } from "../types"
import {
  badgesOf,
  hasBadge,
  levelOf,
  streakOf,
  type Badge,
  type Level,
} from "./game"
import { isTodo } from "./quest"

export type Reward = {
  /** What was done. */
  title: string
  xp: number
  /** A quest that was finished by it. One thing to do is no quest to celebrate. */
  finished: Quest | null
  /** A level that was reached. */
  level: Level | null
  badges: Badge[]
}

export function rewardOf(
  before: Board,
  after: Board,
  earned: Deed[],
  today: string
): Reward {
  const last = earned.find(({ kind }) => kind === "quest")
  const quest = after.quests.find(({ id }) => id === last?.quest)
  const level = levelOf(after.totals.xp)
  const had = new Set(
    badgesOf(before.totals, streakOf(before.days, today))
      .filter(hasBadge)
      .map(({ id }) => id)
  )
  return {
    title: earned[0].title,
    xp: earned.reduce((sum, { xp }) => sum + xp, 0),
    finished: quest && !isTodo(quest) ? quest : null,
    level: level.level > levelOf(before.totals.xp).level ? level : null,
    badges: badgesOf(after.totals, streakOf(after.days, today)).filter(
      (badge) => hasBadge(badge) && !had.has(badge.id)
    ),
  }
}
