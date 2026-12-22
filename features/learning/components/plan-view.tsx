"use client"

import { useQuery } from "@tanstack/react-query"
import { ExternalLinkIcon, PlayIcon } from "lucide-react"
import { parseAsString, parseAsStringLiteral, useQueryState } from "nuqs"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useTRPC } from "@/trpc/client"
import { LEARNING_AI } from "../ai-providers"
import { duration, shortDay } from "../lib/dates"
import {
  dueReviews,
  forecast,
  nextTopics,
  progressOf,
  type Forecast,
} from "../lib/schedule"
import { LEVELS } from "../options"
import type { ActivityDay, LearningPlan } from "../types"
import { Meter } from "./figures"
import { FocusPill } from "./focus-timer"
import { ProgressTab } from "./progress-tab"
import { RoadmapMap } from "./roadmap-map"
import { SettingsTab } from "./settings-tab"
import { Syllabus } from "./syllabus"
import { TodayTab } from "./today-tab"
import { PANELS, TopicSheet, type Panel } from "./topic-sheet"
import { usePlan } from "./use-plan"
import { useToday } from "./use-today"

const TABS = ["roadmap", "syllabus", "today", "progress", "settings"] as const
type Tab = (typeof TABS)[number]

const TAB_LABEL: Record<Tab, string> = {
  roadmap: "Roadmap",
  syllabus: "Syllabus",
  today: "Today",
  progress: "Progress",
  settings: "Settings",
}

function targetText(target: Forecast["target"]) {
  if (!target) return ""
  if (target.daysLeft <= 0)
    return ` · target date ${shortDay(target.date)} has passed`
  if (target.onTrack) return ` · on track for ${shortDay(target.date)}`
  return ` · ${duration(target.neededDaily)} a day needed for ${shortDay(target.date)}`
}

/** One plan: where you are, its roadmap and syllabus, today's study, progress and settings. */
export function PlanView({
  initialPlan,
  initialActivity,
}: {
  initialPlan: LearningPlan
  initialActivity: ActivityDay[]
}) {
  const trpc = useTRPC()
  const { plan, keep } = usePlan(initialPlan)
  const { data: activity } = useQuery(
    trpc.learning.activity.queryOptions(undefined, {
      initialData: initialActivity,
    })
  )
  const today = useToday()
  const [tab, setTab] = useQueryState(
    "tab",
    parseAsStringLiteral(TABS).withDefault("roadmap")
  )
  const [topicId, setTopicId] = useQueryState("topic", parseAsString)
  const [panel, setPanel] = useQueryState(
    "panel",
    parseAsStringLiteral(PANELS).withDefault("learn")
  )

  const [videoId, setVideoId] = useQueryState("video", parseAsString)

  const open = (id: string, at: Panel = "learn", video?: string) => {
    void setVideoId(video ?? null)
    void setPanel(at)
    void setTopicId(id)
  }
  const close = () => {
    void setTopicId(null)
    void setPanel(null)
    void setVideoId(null)
  }

  const progress = progressOf(plan.topics)
  const next = nextTopics(plan, 1)[0]
  const outlook = today ? forecast(plan, activity, today) : null
  const due = today ? dueReviews(plan.topics, today).length : 0

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5 px-4 py-6 sm:px-6 lg:py-8">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            {plan.title}
          </h1>
          {plan.summary && (
            <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
              {plan.summary}
            </p>
          )}
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Badge variant="outline">{LEVELS[plan.level].label}</Badge>
            <Badge variant="outline">
              {LEARNING_AI[plan.ai.provider].label} · {plan.ai.model}
            </Badge>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {plan.notion && (
            <Button variant="outline" asChild>
              <a href={plan.notion.url} target="_blank" rel="noreferrer">
                <ExternalLinkIcon />
                Notion
              </a>
            </Button>
          )}
          {next && (
            <Button onClick={() => open(next.id)}>
              <PlayIcon />
              Continue learning
            </Button>
          )}
        </div>
      </header>

      <section className="space-y-2 rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-sm font-medium">
            {progress.done} of {progress.total} topics · {progress.percent}%
          </p>
          <p className="text-xs text-muted-foreground">
            {progress.remaining
              ? `About ${duration(progress.remaining)} left`
              : "All done"}
            {outlook ? targetText(outlook.target) : ""}
          </p>
        </div>
        <Meter value={progress.percent} label="Progress through the plan" />
        {next && (
          <p className="truncate text-xs text-muted-foreground">
            Next: {next.title}
          </p>
        )}
      </section>

      <Tabs
        value={tab}
        onValueChange={(value) => void setTab(value as Tab)}
        className="gap-4"
      >
        {/* The padding holds the tabs' underline, which would else make this scroll up and down. */}
        <div className="no-scrollbar overflow-x-auto pb-0.5">
          <TabsList>
            {TABS.map((item) => (
              <TabsTrigger key={item} value={item} className="px-3">
                {TAB_LABEL[item]}
                {item === "today" && due > 0 && (
                  <Badge variant="secondary">{due}</Badge>
                )}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        <TabsContent value="roadmap">
          <RoadmapMap plan={plan} today={today} onOpen={open} />
        </TabsContent>
        <TabsContent value="syllabus">
          <Syllabus plan={plan} today={today} keep={keep} onOpen={open} />
        </TabsContent>
        <TabsContent value="today">
          <TodayTab
            plan={plan}
            activity={activity}
            today={today}
            keep={keep}
            onOpen={open}
          />
        </TabsContent>
        <TabsContent value="progress">
          <ProgressTab plan={plan} activity={activity} today={today} />
        </TabsContent>
        <TabsContent value="settings">
          <SettingsTab
            plan={plan}
            activity={activity}
            today={today}
            keep={keep}
          />
        </TabsContent>
      </Tabs>

      <TopicSheet
        plan={plan}
        topicId={topicId}
        panel={panel}
        onPanel={(value) => void setPanel(value)}
        videoId={videoId}
        onVideo={(value) => void setVideoId(value)}
        onOpen={(id) => open(id)}
        onClose={close}
        keep={keep}
        today={today}
      />
      <FocusPill planId={plan.id} keep={keep} today={today} />
    </div>
  )
}
