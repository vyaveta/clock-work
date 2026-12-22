import type {
  ActivityDay,
  LearningPlan,
  PlanSummary,
  Review,
  Topic,
  TopicStatus,
} from "../types"
import { addDays, daysBetween, weekStart } from "./dates"
import { orderedTopics, topicMap } from "./roadmap"

/** Progress, targets, pace, streaks and spaced repetition. Pure: "today" is always passed in. */

/** Days until the next look at a finished topic, growing each time it is still remembered. */
export const REVIEW_INTERVALS = [1, 3, 7, 16, 35, 90] as const

/** A quiz at or above this counts as knowing the topic. */
export const PASS_SCORE = 80

export const firstReview = (today: string): Review => ({
  stage: 0,
  due: addDays(today, REVIEW_INTERVALS[0]),
  last: null,
})

export function nextReview(
  review: Review,
  remembered: boolean,
  today: string
): Review {
  const stage = remembered
    ? Math.min(review.stage + 1, REVIEW_INTERVALS.length - 1)
    : 0
  return { stage, due: addDays(today, REVIEW_INTERVALS[stage]), last: today }
}

/** A topic with a new status: finishing it schedules its first review, going back clears it. */
export function applyStatus(
  topic: Topic,
  status: TopicStatus,
  today: string,
  now: string
): Topic {
  if (topic.status === status) return topic
  const done = status === "done"
  return {
    ...topic,
    status,
    review: done ? firstReview(today) : null,
    completedAt: done ? now : null,
    updatedAt: now,
  }
}

/** Minutes a topic still needs: the estimate less what was studied, but never nothing until it is done. */
export const remainingOf = (topic: Topic) =>
  topic.status === "done"
    ? 0
    : Math.max(topic.minutes - topic.studied, Math.min(topic.minutes, 10))

export function progressOf(topics: Topic[]) {
  const total = topics.length
  const done = topics.filter((topic) => topic.status === "done").length
  const learning = topics.filter((topic) => topic.status === "learning").length
  const totalMinutes = topics.reduce((sum, topic) => sum + topic.minutes, 0)
  const remaining = topics.reduce((sum, topic) => sum + remainingOf(topic), 0)
  const share = totalMinutes
    ? Math.round(((totalMinutes - remaining) / totalMinutes) * 100)
    : 0
  return {
    total,
    done,
    learning,
    totalMinutes,
    remaining,
    studied: topics.reduce((sum, topic) => sum + topic.studied, 0),
    // Never 100 while something is left.
    percent: done === total && total ? 100 : Math.min(99, Math.max(0, share)),
  }
}

/** A topic that needs another one first. */
export const isLocked = (topic: Topic, byId: Map<string, Topic>) =>
  topic.prerequisites.some((id) => {
    const needed = byId.get(id)
    return needed !== undefined && needed.status !== "done"
  })

/** What to study now: what is under way, then what is ready, in the roadmap's order. */
export function nextTopics(
  plan: Pick<LearningPlan, "modules" | "topics">,
  count = 3
): Topic[] {
  const ordered = orderedTopics(plan)
  const byId = topicMap(plan.topics)
  const learning = ordered.filter((topic) => topic.status === "learning")
  const todo = ordered.filter((topic) => topic.status === "todo")
  const ready = todo.filter((topic) => !isLocked(topic, byId))
  return [...learning, ...(ready.length ? ready : todo)].slice(0, count)
}

export const dueReviews = (topics: Topic[], today: string) =>
  topics
    .filter(
      (topic) =>
        topic.status === "done" && topic.review && topic.review.due <= today
    )
    .sort((a, b) => a.review!.due.localeCompare(b.review!.due))

/** Minutes a day that meet the weekly goal. */
export const dailyGoal = (weeklyHours: number) =>
  Math.max(1, Math.round((weeklyHours * 60) / 7))

/** Minutes studied for a plan from `from` to `to`, both included. */
export const minutesBetween = (
  activity: ActivityDay[],
  planId: string,
  from: string,
  to: string
) =>
  activity
    .filter((day) => day.date >= from && day.date <= to)
    .reduce((sum, day) => sum + (day.byPlan[planId] ?? 0), 0)

export const weekMinutes = (
  activity: ActivityDay[],
  planId: string,
  today: string
) => minutesBetween(activity, planId, weekStart(today), today)

export type Forecast = {
  remaining: number
  dailyGoal: number
  /** When it is finished if the daily goal is met from today. */
  plannedFinish: string | null
  /** Minutes a day actually studied lately, over up to two weeks. */
  pace: number
  paceFinish: string | null
  target: {
    date: string
    /** Today included; zero or less once the date has passed. */
    daysLeft: number
    neededDaily: number
    onTrack: boolean
    behindDays: number
  } | null
}

/** The day `minutes` are done at `daily` minutes a day, starting today. */
const finishDay = (today: string, minutes: number, daily: number) =>
  // Ten years is as good as never, and keeps the date a sensible one.
  addDays(today, Math.min(3650, Math.max(0, Math.ceil(minutes / daily) - 1)))

export function forecast(
  plan: Pick<LearningPlan, "id" | "topics" | "targets" | "startedOn">,
  activity: ActivityDay[],
  today: string
): Forecast {
  const { remaining } = progressOf(plan.topics)
  const goal = dailyGoal(plan.targets.weeklyHours)
  const plannedFinish = remaining ? finishDay(today, remaining, goal) : null

  const days = Math.min(14, Math.max(1, daysBetween(plan.startedOn, today) + 1))
  const pace = Math.round(
    minutesBetween(activity, plan.id, addDays(today, 1 - days), today) / days
  )
  // Two days of history say nothing about a pace.
  const paceFinish =
    remaining && pace > 0 && days >= 3
      ? finishDay(today, remaining, pace)
      : null

  let target: Forecast["target"] = null
  if (plan.targets.date) {
    const date = plan.targets.date
    const daysLeft = daysBetween(today, date) + 1
    const late = plannedFinish !== null && plannedFinish > date
    target = {
      date,
      daysLeft,
      neededDaily: daysLeft > 0 ? Math.ceil(remaining / daysLeft) : remaining,
      onTrack: !late,
      behindDays: late ? daysBetween(date, plannedFinish) : 0,
    }
  }
  return {
    remaining,
    dailyGoal: goal,
    plannedFinish,
    pace,
    paceFinish,
    target,
  }
}

/**
 * A date for each module: the work left from `from` is spread up to the target date, or done at the daily goal when
 * there is no date (or it has passed). Kept in the plan, so the dates stand still until the targets change. A module
 * that is already finished keeps the date it had.
 */
export function planSchedule(
  plan: Pick<LearningPlan, "modules" | "topics" | "targets" | "schedule">,
  from: string
): Record<string, string> {
  const { remaining } = progressOf(plan.topics)
  const days = plan.targets.date ? daysBetween(from, plan.targets.date) + 1 : 0
  const daily =
    days > 0 && remaining
      ? remaining / days
      : dailyGoal(plan.targets.weeklyHours)
  const schedule: Record<string, string> = {}
  let ahead = 0
  for (const section of plan.modules) {
    const left = plan.topics
      .filter((topic) => topic.moduleId === section.id)
      .reduce((sum, topic) => sum + remainingOf(topic), 0)
    ahead += left
    const kept = left === 0 ? plan.schedule[section.id] : undefined
    schedule[section.id] = kept ?? finishDay(from, ahead, daily)
  }
  return schedule
}

export type Milestone = {
  moduleId: string
  title: string
  done: boolean
  due: string | null
  late: boolean
}

export function milestones(
  plan: Pick<LearningPlan, "modules" | "topics" | "schedule">,
  today: string
): Milestone[] {
  return plan.modules.map((module) => {
    const topics = plan.topics.filter((topic) => topic.moduleId === module.id)
    const done = topics.every((topic) => topic.status === "done")
    const due = plan.schedule[module.id] ?? null
    return {
      moduleId: module.id,
      title: module.title,
      done,
      due,
      late: !done && due !== null && due < today,
    }
  })
}

const isActive = (day: ActivityDay) =>
  day.minutes > 0 || day.completed > 0 || day.reviews > 0

/** Days in a row with something studied. Today only breaks the run once it is over. */
export function streakOf(activity: ActivityDay[], today: string) {
  const active = new Set(activity.filter(isActive).map((day) => day.date))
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

export type Achievement = {
  id: string
  label: string
  description: string
  earned: boolean
}

export function achievements(
  plan: Pick<LearningPlan, "modules" | "topics">,
  activity: ActivityDay[],
  today: string
): Achievement[] {
  const { done, total } = progressOf(plan.topics)
  const { longest } = streakOf(activity, today)
  const moduleDone = plan.modules.some((module) =>
    plan.topics
      .filter((topic) => topic.moduleId === module.id)
      .every((topic) => topic.status === "done")
  )
  return [
    {
      id: "first",
      label: "First step",
      description: "Finish a topic",
      earned: done >= 1,
    },
    {
      id: "module",
      label: "Module master",
      description: "Finish a whole module",
      earned: moduleDone,
    },
    {
      id: "quiz",
      label: "Quiz ace",
      description: "Score 100% on a quiz",
      earned: plan.topics.some((topic) => topic.quiz?.best === 100),
    },
    {
      id: "streak3",
      label: "On a roll",
      description: "Study 3 days in a row",
      earned: longest >= 3,
    },
    {
      id: "streak7",
      label: "Week warrior",
      description: "Study 7 days in a row",
      earned: longest >= 7,
    },
    {
      id: "streak30",
      label: "Unstoppable",
      description: "Study 30 days in a row",
      earned: longest >= 30,
    },
    {
      id: "half",
      label: "Halfway",
      description: "Finish half the topics",
      earned: total > 0 && done * 2 >= total,
    },
    {
      id: "all",
      label: "Mission complete",
      description: "Finish every topic",
      earned: total > 0 && done === total,
    },
  ]
}

export function summarize(plan: LearningPlan, today: string): PlanSummary {
  const progress = progressOf(plan.topics)
  return {
    id: plan.id,
    title: plan.title,
    subject: plan.subject,
    level: plan.level,
    total: progress.total,
    done: progress.done,
    percent: progress.percent,
    nextTopic: nextTopics(plan, 1)[0]?.title ?? null,
    dueReviews: dueReviews(plan.topics, today).length,
    targetDate: plan.targets.date,
    hasNotion: Boolean(plan.notion),
    updatedAt: plan.updatedAt,
  }
}
