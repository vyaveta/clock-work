"use client"

import { useMutation, useQuery } from "@tanstack/react-query"
import { CheckIcon, FlameIcon, PlayIcon, RotateCcwIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { useTRPC } from "@/trpc/client"
import { daysBetween, duration } from "../lib/dates"
import { topicNumbers } from "../lib/roadmap"
import {
  dailyGoal,
  dueReviews,
  nextTopics,
  streakOf,
  weekMinutes,
} from "../lib/schedule"
import { timecode, unfinished, watchedPercent } from "../lib/video"
import type { ActivityDay, LearningPlan, Topic } from "../types"
import { Meter, Panel } from "./figures"
import { useStartFocus } from "./focus-timer"
import type { Panel as TopicPanel } from "./topic-sheet"
import { saving, type Keep } from "./use-plan"
import { VideoThumb } from "./video-thumb"

const ago = (day: string, today: string) => {
  const days = daysBetween(day, today)
  return days <= 0 ? "Due today" : `Due ${days} day${days === 1 ? "" : "s"} ago`
}

/** What to do today: the daily goal, reviews that are due and what comes next. */
export function TodayTab({
  plan,
  activity,
  today,
  keep,
  onOpen,
}: {
  plan: LearningPlan
  activity: ActivityDay[]
  today: string
  keep: Keep
  onOpen: (topicId: string, panel?: TopicPanel, videoId?: string) => void
}) {
  const trpc = useTRPC()
  const videos = useQuery(
    trpc.learning.videos.queryOptions({ planId: plan.id })
  )
  const review = useMutation(
    trpc.learning.review.mutationOptions(
      saving(keep, "Could not save the review")
    )
  )
  const startFocus = useStartFocus(keep, today)
  if (!today) return <Skeleton className="h-64 w-full" />

  const goal = dailyGoal(plan.targets.weeklyHours)
  const studied =
    activity.find((day) => day.date === today)?.byPlan[plan.id] ?? 0
  const week = weekMinutes(activity, plan.id, today)
  const weekGoal = Math.round(plan.targets.weeklyHours * 60)
  const streak = streakOf(activity, today)
  const due = dueReviews(plan.topics, today)
  const next = nextTopics(plan, 3)
  const numbers = topicNumbers(plan)
  const titles = new Map(plan.topics.map((topic) => [topic.id, topic.title]))
  const watching = unfinished(videos.data ?? []).slice(0, 3)

  const study = (topic: Topic) => {
    startFocus(plan.id, topic.id, topic.title)
    onOpen(topic.id)
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-3">
        <Panel
          title="Today's goal"
          hint={`${duration(goal)} a day keeps your weekly hours`}
        >
          <p className="mb-2 text-2xl font-semibold">{duration(studied)}</p>
          <Meter
            value={studied}
            max={goal}
            label="Today's study time against the daily goal"
          />
          <p className="mt-2 text-xs text-muted-foreground">
            {studied >= goal
              ? "Goal reached. Well done."
              : `${duration(goal - studied)} to go`}
          </p>
        </Panel>
        <Panel title="This week" hint="Monday to Sunday">
          <p className="mb-2 text-2xl font-semibold">{duration(week)}</p>
          <Meter
            value={week}
            max={weekGoal}
            label="This week's study time against the weekly hours"
          />
          <p className="mt-2 text-xs text-muted-foreground">
            of {duration(weekGoal)}
          </p>
        </Panel>
        <Panel title="Streak" hint="Days in a row with something studied">
          <p className="flex items-center gap-2 text-2xl font-semibold">
            <FlameIcon
              className={
                streak.current
                  ? "size-6 text-chart-4"
                  : "size-6 text-muted-foreground"
              }
            />
            {streak.current} day{streak.current === 1 ? "" : "s"}
          </p>
          <p className="mt-2 text-xs text-muted-foreground">
            {streak.today
              ? "Done for today."
              : streak.current
                ? "Study today to keep it going."
                : "Start one today."}
          </p>
        </Panel>
      </div>

      {watching.length > 0 && (
        <Panel title="Continue watching" hint="Carry on where you stopped">
          <ul className="grid gap-3 md:grid-cols-3">
            {watching.map((video) => (
              <li key={`${video.topicId}:${video.videoId}`}>
                <button
                  type="button"
                  aria-haspopup="dialog"
                  onClick={() => onOpen(video.topicId, "videos", video.videoId)}
                  className="flex w-full items-start gap-3 rounded-lg border p-2 text-left transition-colors hover:border-primary/60 md:flex-col"
                >
                  <VideoThumb
                    videoId={video.videoId}
                    percent={watchedPercent(video)}
                    className="md:w-full"
                  />
                  <span className="min-w-0">
                    <span className="line-clamp-2 text-sm font-medium">
                      {video.title}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {watchedPercent(video)}% · at {timecode(video.position)} ·{" "}
                      {titles.get(video.topicId)}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Panel
        title="Reviews due"
        hint="A quick look before you forget. Say what you remembered."
      >
        {due.length ? (
          <ul className="divide-y">
            {due.map((topic) => (
              <li
                key={topic.id}
                className="flex flex-wrap items-center gap-2 py-2"
              >
                <button
                  type="button"
                  aria-haspopup="dialog"
                  onClick={() => onOpen(topic.id)}
                  className="min-w-0 flex-1 text-left"
                >
                  <span className="block truncate text-sm font-medium">
                    <span className="mr-2 text-xs text-muted-foreground tabular-nums">
                      {numbers.get(topic.id)}
                    </span>
                    {topic.title}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {ago(topic.review!.due, today)}
                  </span>
                </button>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-haspopup="dialog"
                  onClick={() => onOpen(topic.id, "quiz")}
                >
                  Quiz me
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={review.isPending}
                  onClick={() =>
                    review.mutate({
                      planId: plan.id,
                      topicId: topic.id,
                      remembered: false,
                      today,
                    })
                  }
                >
                  <RotateCcwIcon />
                  Forgot
                </Button>
                <Button
                  size="sm"
                  disabled={review.isPending}
                  onClick={() =>
                    review.mutate({
                      planId: plan.id,
                      topicId: topic.id,
                      remembered: true,
                      today,
                    })
                  }
                >
                  <CheckIcon />
                  Remembered
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">
            Nothing to review. Finished topics come back after 1, 3, 7, 16, 35
            and 90 days.
          </p>
        )}
      </Panel>

      <Panel
        title="Up next"
        hint="What you are learning, then what you are ready for"
      >
        {next.length ? (
          <ul className="grid gap-3 md:grid-cols-3">
            {next.map((topic) => (
              <li
                key={topic.id}
                className="flex flex-col gap-2 rounded-lg border p-3"
              >
                <p className="text-xs text-muted-foreground">
                  {numbers.get(topic.id)} · {duration(topic.minutes)}
                </p>
                <button
                  type="button"
                  aria-haspopup="dialog"
                  onClick={() => onOpen(topic.id)}
                  className="text-left text-sm font-medium"
                >
                  {topic.title}
                </button>
                <p className="line-clamp-2 text-xs text-muted-foreground">
                  {topic.summary}
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-auto"
                  onClick={() => study(topic)}
                >
                  <PlayIcon />
                  Study now
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">
            Every topic is done. Keep the reviews going.
          </p>
        )}
      </Panel>
    </div>
  )
}
