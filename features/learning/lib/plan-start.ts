/** A new plan that is filled in already, from a link: `?new=1&subject=Python&hours=5`. Pika makes these. */
import { DEPTHS, LEVELS, PLAN_LIMITS } from "../options"
import type { Depth, Level } from "../types"

export type PlanStart = {
  subject: string
  level?: Level
  depth?: Depth
  hours?: number
  /** yyyy-mm-dd */
  targetDate?: string
  goal: string
}

/** Null when the link doesn't ask for a new plan. Whatever can't be used is left for the person to fill in. */
export function readPlanStart(params: {
  get: (name: string) => string | null
}): PlanStart | null {
  if (params.get("new") !== "1") return null
  const level = params.get("level") ?? ""
  const depth = params.get("depth") ?? ""
  const hours = Number(params.get("hours") || NaN)
  const by = params.get("by") ?? ""
  return {
    subject: (params.get("subject") ?? "").trim().slice(0, PLAN_LIMITS.subject),
    goal: (params.get("goal") ?? "").trim().slice(0, PLAN_LIMITS.goal),
    level: Object.hasOwn(LEVELS, level) ? (level as Level) : undefined,
    depth: Object.hasOwn(DEPTHS, depth) ? (depth as Depth) : undefined,
    hours:
      hours >= PLAN_LIMITS.minHours && hours <= PLAN_LIMITS.maxHours
        ? hours
        : undefined,
    targetDate:
      /^\d{4}-\d{2}-\d{2}$/.test(by) && !Number.isNaN(Date.parse(by))
        ? by
        : undefined,
  }
}
