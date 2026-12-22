"use client"

import {
  CircleCheckIcon,
  CircleIcon,
  LockIcon,
  TriangleAlertIcon,
  TrophyIcon,
} from "lucide-react"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { duration, longDay, shortDay } from "../lib/dates"
import {
  achievements,
  forecast,
  milestones,
  progressOf,
  type Forecast,
} from "../lib/schedule"
import type { ActivityDay, LearningPlan } from "../types"
import { Panel, Stat } from "./figures"
import { StudyCalendarGrid, WeeklyChart } from "./study-charts"

function forecastLines(plan: LearningPlan, outlook: Forecast) {
  if (!outlook.remaining) return ["Every topic is done."]
  const lines = [
    `At your goal of ${duration(outlook.dailyGoal)} a day you finish on ${longDay(outlook.plannedFinish!)}.`,
    outlook.paceFinish
      ? `At your recent pace (${duration(outlook.pace)} a day) you finish on ${longDay(outlook.paceFinish)}.`
      : "Study for a few days to see your real pace.",
  ]
  const target = outlook.target
  if (target)
    lines.push(
      target.daysLeft <= 0
        ? `Your target date, ${longDay(target.date)}, has passed. Set a new one in Settings.`
        : target.onTrack
          ? `You are on track for your target of ${longDay(target.date)}.`
          : `To make ${longDay(target.date)}, study ${duration(target.neededDaily)} a day (${target.behindDays} day${target.behindDays === 1 ? "" : "s"} behind as it is).`
    )
  else if (!plan.targets.date)
    lines.push("Set a target date in Settings to see whether you are on track.")
  return lines
}

/** How far along the plan is, how the time went, and what has been earned. */
export function ProgressTab({
  plan,
  activity,
  today,
}: {
  plan: LearningPlan
  activity: ActivityDay[]
  today: string
}) {
  if (!today) return <Skeleton className="h-64 w-full" />

  const progress = progressOf(plan.topics)
  const scores = plan.topics.flatMap((topic) =>
    topic.quiz ? [topic.quiz.best] : []
  )
  const average = scores.length
    ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length)
    : null
  const outlook = forecast(plan, activity, today)
  const steps = milestones(plan, today)
  const badges = achievements(plan, activity, today)

  return (
    <div className="space-y-4">
      <section className="grid divide-y rounded-xl border bg-card sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
        <Stat
          label="Topics done"
          value={`${progress.done} of ${progress.total}`}
          hint={`${progress.percent}% of the time`}
        />
        <Stat
          label="Time studied"
          value={duration(progress.studied)}
          hint="Timer and logged time"
        />
        <Stat
          label="Time left"
          value={duration(progress.remaining)}
          hint="Estimate"
        />
        <Stat
          label="Quiz average"
          value={average === null ? "–" : `${average}%`}
          hint={
            scores.length
              ? `Best scores of ${scores.length} topic${scores.length === 1 ? "" : "s"}`
              : "No quizzes yet"
          }
        />
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <WeeklyChart
          planId={plan.id}
          weeklyHours={plan.targets.weeklyHours}
          activity={activity}
          today={today}
        />
        <StudyCalendarGrid
          planId={plan.id}
          weeklyHours={plan.targets.weeklyHours}
          activity={activity}
          today={today}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="When you will finish">
          <ul className="space-y-2 text-sm">
            {forecastLines(plan, outlook).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </Panel>

        <Panel
          title="Milestones"
          hint="A date for each module, set from your targets"
        >
          <ol className="space-y-2">
            {steps.map((step, index) => (
              <li
                key={step.moduleId}
                className="flex items-center gap-2 text-sm"
              >
                {step.done ? (
                  <CircleCheckIcon
                    aria-label="Done"
                    className="size-4 shrink-0 text-primary"
                  />
                ) : step.late ? (
                  <TriangleAlertIcon
                    aria-label="Late"
                    className="size-4 shrink-0 text-destructive"
                  />
                ) : (
                  <CircleIcon
                    aria-label="Coming up"
                    className="size-4 shrink-0 text-muted-foreground"
                  />
                )}
                <span
                  className={cn(
                    "min-w-0 flex-1 truncate",
                    step.done && "text-muted-foreground line-through"
                  )}
                >
                  {index + 1}. {step.title}
                </span>
                <span
                  className={cn(
                    "shrink-0 text-xs",
                    step.late ? "text-destructive" : "text-muted-foreground"
                  )}
                >
                  {step.done
                    ? "Done"
                    : step.due
                      ? `${step.late ? "Was due " : ""}${shortDay(step.due)}`
                      : ""}
                </span>
              </li>
            ))}
          </ol>
        </Panel>
      </div>

      <Panel
        title="Achievements"
        hint={`${badges.filter((badge) => badge.earned).length} of ${badges.length} earned`}
      >
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {badges.map((badge) => (
            <li
              key={badge.id}
              className={cn(
                "flex items-center gap-2.5 rounded-lg border p-2.5",
                badge.earned
                  ? "border-primary/40 bg-primary/5"
                  : "text-muted-foreground"
              )}
            >
              {badge.earned ? (
                <TrophyIcon
                  aria-label="Earned"
                  className="size-5 shrink-0 text-chart-3"
                />
              ) : (
                <LockIcon
                  aria-label="Not earned yet"
                  className="size-5 shrink-0"
                />
              )}
              <span>
                <span className="block text-sm font-medium">{badge.label}</span>
                <span className="block text-xs text-muted-foreground">
                  {badge.description}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  )
}
