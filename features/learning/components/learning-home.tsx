"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import { PlusIcon } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { useTRPC } from "@/trpc/client"
import { daysBetween, duration, shortDay, weekStart } from "../lib/dates"
import { readPlanStart } from "../lib/plan-start"
import { streakOf, summarize } from "../lib/schedule"
import { LEVELS } from "../options"
import type { ActivityDay, LearningPlan, PlanSummary } from "../types"
import { Meter, Stat } from "./figures"
import { LearningNav } from "./learning-nav"
import { NewPlanForm } from "./new-plan-form"
import { useToday } from "./use-today"

function targetNote(summary: PlanSummary, today: string) {
  if (!summary.targetDate) return null
  if (!today || summary.done === summary.total)
    return `Target ${shortDay(summary.targetDate)}`
  const left = daysBetween(today, summary.targetDate)
  if (left < 0) return `Target ${shortDay(summary.targetDate)} passed`
  return left === 0
    ? "Target is today"
    : `${left} day${left === 1 ? "" : "s"} to ${shortDay(summary.targetDate)}`
}

function PlanCard({ summary, today }: { summary: PlanSummary; today: string }) {
  const target = targetNote(summary, today)
  return (
    <Link
      href={`/campaigns/learning/${summary.id}`}
      className="flex flex-col gap-3 rounded-xl border bg-card p-4 transition-colors outline-none hover:border-primary/60 focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <div className="flex items-start justify-between gap-2">
        <h2 className="line-clamp-2 font-medium">{summary.title}</h2>
        <Badge variant="outline">{LEVELS[summary.level].label}</Badge>
      </div>
      <div className="space-y-1.5">
        <Meter value={summary.percent} label={`Progress in ${summary.title}`} />
        <p className="text-xs text-muted-foreground">
          {summary.done} of {summary.total} topics · {summary.percent}%
        </p>
      </div>
      <p className="line-clamp-1 text-sm">
        {summary.nextTopic
          ? `Next: ${summary.nextTopic}`
          : "Everything learned"}
      </p>
      <div className="mt-auto flex flex-wrap gap-1.5">
        {summary.dueReviews > 0 && (
          <Badge variant="secondary">
            {summary.dueReviews} review{summary.dueReviews === 1 ? "" : "s"} due
          </Badge>
        )}
        {target && <Badge variant="outline">{target}</Badge>}
        {summary.hasNotion && <Badge variant="outline">Notion</Badge>}
      </div>
    </Link>
  )
}

export function LearningHome({
  initialPlans,
  initialActivity,
}: {
  initialPlans: LearningPlan[]
  initialActivity: ActivityDay[]
}) {
  const trpc = useTRPC()
  const today = useToday()
  const { data: plans } = useQuery(
    trpc.learning.list.queryOptions(undefined, { initialData: initialPlans })
  )
  const { data: activity } = useQuery(
    trpc.learning.activity.queryOptions(undefined, {
      initialData: initialActivity,
    })
  )
  const [pressed, setPressed] = useState(false)
  const router = useRouter()
  const params = useSearchParams()
  // A link can ask for a new plan, filled in.
  const start = readPlanStart(params)
  const creating = pressed || start !== null

  const summaries = plans.map((plan) => summarize(plan, today))
  const total = summaries.reduce((sum, plan) => sum + plan.total, 0)
  const done = summaries.reduce((sum, plan) => sum + plan.done, 0)
  const reviews = summaries.reduce((sum, plan) => sum + plan.dueReviews, 0)
  const streak = today ? streakOf(activity, today) : null
  const week = today
    ? activity
        .filter((day) => day.date >= weekStart(today))
        .reduce((sum, day) => sum + day.minutes, 0)
    : 0

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
      <LearningNav current="plans" />
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Learning Campaign
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Name anything you want to learn. Your AI maps out every topic,
            teaches and quizzes you, and you follow your progress here or in
            Notion.
          </p>
        </div>
        {plans.length > 0 && !creating && (
          <Button onClick={() => setPressed(true)}>
            <PlusIcon />
            New plan
          </Button>
        )}
      </header>

      {plans.length > 0 && (
        <section className="grid divide-y rounded-xl border bg-card sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
          <Stat
            label="Topics learned"
            value={done}
            hint={`of ${total} across ${plans.length} plan${plans.length === 1 ? "" : "s"}`}
          />
          <Stat
            label="Studied this week"
            value={duration(week)}
            hint="Timer and logged time"
          />
          <Stat
            label="Streak"
            value={`${streak?.current ?? 0} day${streak?.current === 1 ? "" : "s"}`}
            hint={
              streak && !streak.today && streak.current > 0
                ? "Study today to keep it"
                : `Best: ${streak?.longest ?? 0}`
            }
          />
          <Stat
            label="Reviews due"
            value={reviews}
            hint={reviews ? "A few minutes keeps them fresh" : "All caught up"}
          />
        </section>
      )}

      {(creating || plans.length === 0) && (
        <NewPlanForm
          // Another link starts another plan.
          key={params.toString()}
          start={start}
          onCancel={
            plans.length
              ? () => {
                  setPressed(false)
                  if (start) router.replace("/campaigns/learning")
                }
              : undefined
          }
        />
      )}

      {summaries.length > 0 && (
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {summaries.map((summary) => (
            <PlanCard key={summary.id} summary={summary} today={today} />
          ))}
        </section>
      )}
    </div>
  )
}
