"use client"

import { useState, type FormEvent } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ClockIcon,
  SplitIcon,
  TimerIcon,
  Trash2Icon,
} from "lucide-react"
import { toast } from "sonner"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Spinner } from "@/components/ui/spinner"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { MusicButton } from "@/features/music/components/music-button"
import { useTRPC } from "@/trpc/client"
import { duration, shortDay } from "../lib/dates"
import { orderedTopics, topicNumbers } from "../lib/roadmap"
import { isLocked } from "../lib/schedule"
import { PLAN_LIMITS } from "../options"
import type { LearningPlan, Topic, TopicStatus } from "../types"
import { learningPost } from "./api"
import { AskTab } from "./ask-tab"
import { ExplainTab } from "./explain-tab"
import { TimerControls, useFocusTimer, useStartFocus } from "./focus-timer"
import { LessonTab } from "./lesson-tab"
import { NotesTab } from "./notes-tab"
import { QuizTab } from "./quiz-tab"
import { DIFFICULTY_LABEL, STATUS_LABEL, StatusIcon } from "./status"
import { saving, type Keep } from "./use-plan"
import { dropVideo } from "./video-session"
import { VideosTab } from "./videos-tab"
import { VivaTab } from "./viva-tab"

export const PANELS = [
  "learn",
  "videos",
  "quiz",
  "viva",
  "explain",
  "ask",
  "notes",
] as const
export type Panel = (typeof PANELS)[number]

const PANEL_LABEL: Record<Panel, string> = {
  learn: "Learn",
  videos: "Videos",
  quiz: "Quiz",
  viva: "Q&A with Pika",
  explain: "Explain it",
  ask: "Ask a tutor",
  notes: "Notes",
}

type Props = {
  plan: LearningPlan
  panel: Panel
  onPanel: (panel: Panel) => void
  /** The video picked on the Videos tab, if one was. */
  videoId: string | null
  onVideo: (videoId: string | null) => void
  onOpen: (topicId: string) => void
  onClose: () => void
  keep: Keep
  today: string
}

/** Everything about one topic, in a panel over the plan. */
export function TopicSheet({
  topicId,
  ...props
}: Props & { topicId: string | null }) {
  // The last topic stays on screen while the panel slides away.
  const [last, setLast] = useState(topicId)
  if (topicId && topicId !== last) setLast(topicId)
  const topic = props.plan.topics.find((item) => item.id === (topicId ?? last))
  return (
    <Sheet
      open={Boolean(topicId && topic)}
      onOpenChange={(open) => !open && props.onClose()}
    >
      <SheetContent className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-2xl">
        {topic && <TopicPanel key={topic.id} topic={topic} {...props} />}
      </SheetContent>
    </Sheet>
  )
}

function TopicPanel({
  plan,
  topic,
  panel,
  onPanel,
  videoId,
  onVideo,
  onOpen,
  onClose,
  keep,
  today,
}: Props & { topic: Topic }) {
  const trpc = useTRPC()
  // A video search picked on the lesson, carried over to the Videos tab.
  const [videoSearch, setVideoSearch] = useState("")
  const content = useQuery(
    trpc.learning.content.queryOptions({ planId: plan.id, topicId: topic.id })
  )
  const setStatus = useMutation(
    trpc.learning.setStatus.mutationOptions(saving(keep, "Could not save that"))
  )
  const { timer } = useFocusTimer()
  const startFocus = useStartFocus(keep, today)

  const section = plan.modules.find((item) => item.id === topic.moduleId)
  const order = orderedTopics(plan)
  const at = order.findIndex((item) => item.id === topic.id)
  const byId = new Map(plan.topics.map((item) => [item.id, item]))
  const needs = topic.prerequisites.flatMap((id) => byId.get(id) ?? [])
  const timing = timer?.planId === plan.id && timer.topicId === topic.id

  return (
    <>
      <SheetHeader className="gap-2 border-b pr-12">
        <p className="text-xs text-muted-foreground">
          Topic {topicNumbers(plan).get(topic.id)} · {section?.title}
        </p>
        <SheetTitle className="text-lg leading-snug">{topic.title}</SheetTitle>
        <SheetDescription>
          {topic.summary || "A topic you added."}
        </SheetDescription>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="outline">{duration(topic.minutes)}</Badge>
          <Badge variant="outline">
            {DIFFICULTY_LABEL[topic.difficulty - 1]}
          </Badge>
          {topic.studied > 0 && (
            <Badge variant="outline">Studied {duration(topic.studied)}</Badge>
          )}
          {topic.review && (
            <Badge variant="secondary">
              Review {shortDay(topic.review.due)}
            </Badge>
          )}
        </div>
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          spacing={0}
          value={topic.status}
          onValueChange={(value) =>
            value &&
            today &&
            setStatus.mutate({
              planId: plan.id,
              topicId: topic.id,
              status: value as TopicStatus,
              today,
            })
          }
          aria-label="How far you are"
          data-pika="ask"
        >
          {(Object.keys(STATUS_LABEL) as TopicStatus[]).map((status) => (
            <ToggleGroupItem
              key={status}
              value={status}
              className="gap-1.5 px-3"
            >
              <StatusIcon status={status} className="size-3.5" />
              {STATUS_LABEL[status]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {needs.length > 0 && (
          <div
            data-pika="free"
            className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground"
          >
            <span>
              {isLocked(topic, byId) ? "Learn these first:" : "Builds on:"}
            </span>
            {needs.map((need) => (
              <button
                key={need.id}
                type="button"
                onClick={() => onOpen(need.id)}
                className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-foreground hover:bg-muted"
              >
                <StatusIcon status={need.status} className="size-3" />
                {need.title}
              </button>
            ))}
          </div>
        )}
      </SheetHeader>

      <Tabs
        value={panel}
        onValueChange={(value) => onPanel(value as Panel)}
        className="min-h-0 flex-1 gap-0"
      >
        <div className="no-scrollbar overflow-x-auto border-b px-4 pb-0.5">
          <TabsList variant="line">
            {PANELS.map((item) => (
              <TabsTrigger key={item} value={item}>
                {PANEL_LABEL[item]}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {/* Kept mounted, so a half-done quiz or chat survives a look at another tab. */}
          <TabsContent
            value="learn"
            forceMount
            className="data-[state=inactive]:hidden"
          >
            <LessonTab
              plan={plan}
              topic={topic}
              lesson={content.data?.lesson ?? null}
              loading={content.isLoading}
              today={today}
              keep={keep}
              onFindVideos={(query) => {
                setVideoSearch(query)
                onPanel("videos")
              }}
            />
          </TabsContent>
          {/* Not kept mounted: a video that is playing moves to the mini player when you look elsewhere. */}
          <TabsContent value="videos">
            <VideosTab
              plan={plan}
              topic={topic}
              videoId={videoId}
              onVideo={onVideo}
              suggestions={
                content.data?.lesson?.searches.flatMap((item) =>
                  item.kind === "video" ? item.query : []
                ) ?? []
              }
              search={videoSearch}
              onClose={onClose}
            />
          </TabsContent>
          <TabsContent
            value="quiz"
            forceMount
            className="data-[state=inactive]:hidden"
          >
            <QuizTab
              plan={plan}
              topic={topic}
              quiz={content.data?.quiz ?? null}
              loading={content.isLoading}
              today={today}
              keep={keep}
            />
          </TabsContent>
          <TabsContent
            value="viva"
            forceMount
            className="data-[state=inactive]:hidden"
          >
            <VivaTab
              plan={plan}
              topic={topic}
              reports={content.data?.vivas ?? []}
              loading={content.isLoading}
              active={panel === "viva"}
              today={today}
              keep={keep}
              onNotes={() => onPanel("notes")}
            />
          </TabsContent>
          <TabsContent
            value="explain"
            forceMount
            className="data-[state=inactive]:hidden"
          >
            <ExplainTab plan={plan} topic={topic} today={today} keep={keep} />
          </TabsContent>
          <TabsContent
            value="ask"
            forceMount
            className="data-[state=inactive]:hidden"
          >
            <AskTab plan={plan} topic={topic} />
          </TabsContent>
          <TabsContent
            value="notes"
            forceMount
            className="data-[state=inactive]:hidden"
          >
            <NotesTab
              plan={plan}
              topic={topic}
              reports={content.data?.vivas ?? []}
              keep={keep}
            />
          </TabsContent>
        </div>
      </Tabs>

      <div className="space-y-2 border-t p-3">
        {timer?.planId === plan.id && (
          <TimerControls planId={plan.id} keep={keep} today={today} />
        )}
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            variant="outline"
            size="sm"
            disabled={at <= 0}
            onClick={() => onOpen(order[at - 1].id)}
            aria-label="Previous topic"
          >
            <ChevronLeftIcon />
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={at < 0 || at >= order.length - 1}
            onClick={() => onOpen(order[at + 1].id)}
          >
            Next
            <ChevronRightIcon />
          </Button>
          {!timing && (
            <Button
              size="sm"
              onClick={() => startFocus(plan.id, topic.id, topic.title)}
            >
              <TimerIcon />
              Focus
            </Button>
          )}
          <LogTime plan={plan} topic={topic} today={today} keep={keep} />
          <MusicButton />
          <span className="ml-auto flex items-center gap-1">
            {topic.status !== "done" && (
              <BreakDown
                plan={plan}
                topic={topic}
                keep={keep}
                onOpen={onOpen}
              />
            )}
            <Remove plan={plan} topic={topic} keep={keep} onClose={onClose} />
          </span>
        </div>
      </div>
    </>
  )
}

/** Adds time studied away from the timer. */
function LogTime({
  plan,
  topic,
  today,
  keep,
}: {
  plan: LearningPlan
  topic: Topic
  today: string
  keep: Keep
}) {
  const trpc = useTRPC()
  const [open, setOpen] = useState(false)
  const [minutes, setMinutes] = useState("30")
  const log = useMutation(
    trpc.learning.logTime.mutationOptions(
      saving(keep, "Could not log your time")
    )
  )
  const value = Math.round(Number(minutes))
  const valid = value >= 1 && value <= PLAN_LIMITS.logMinutes

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!valid || !today) return
    log.mutate(
      { planId: plan.id, topicId: topic.id, minutes: value, today },
      {
        onSuccess: () => {
          setOpen(false)
          toast.success(`Logged ${duration(value)}`)
        },
      }
    )
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm">
          <ClockIcon />
          Add time
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64">
        <form onSubmit={submit} className="flex items-center gap-2">
          <Input
            type="number"
            min={1}
            max={PLAN_LIMITS.logMinutes}
            value={minutes}
            onChange={(event) => setMinutes(event.target.value)}
            aria-label="Minutes studied"
          />
          <span className="text-xs text-muted-foreground">minutes</span>
          <Button type="submit" size="sm" disabled={!valid || log.isPending}>
            Add
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  )
}

/** Asks the AI to split a hard topic into smaller ones to learn first. */
function BreakDown({
  plan,
  topic,
  keep,
  onOpen,
}: {
  plan: LearningPlan
  topic: Topic
  keep: Keep
  onOpen: (topicId: string) => void
}) {
  const split = useMutation({
    mutationFn: () =>
      learningPost<{ plan: LearningPlan }>("topics", {
        action: "breakdown",
        planId: plan.id,
        topicId: topic.id,
      }),
    onSuccess: ({ plan: next }) => {
      keep(next)
      const known = new Set(plan.topics.map((item) => item.id))
      const added = next.topics.filter((item) => !known.has(item.id))
      toast.success(`Added ${added.length} smaller topics to learn first`)
      if (added[0]) onOpen(added[0].id)
    },
    onError: (error) => {
      toast.error("Could not break it down", { description: error.message })
    },
  })
  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={() => split.mutate()}
      disabled={split.isPending}
    >
      {split.isPending ? <Spinner /> : <SplitIcon />}
      Too hard? Split it
    </Button>
  )
}

function Remove({
  plan,
  topic,
  keep,
  onClose,
}: {
  plan: LearningPlan
  topic: Topic
  keep: Keep
  onClose: () => void
}) {
  const trpc = useTRPC()
  const remove = useMutation(
    trpc.learning.removeTopic.mutationOptions(
      saving(keep, "Could not remove the topic")
    )
  )
  const removed = () => {
    dropVideo(plan.id, topic.id)
    onClose()
  }
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label="Remove this topic">
          <Trash2Icon />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Remove “{topic.title}”?</AlertDialogTitle>
          <AlertDialogDescription>
            Its lesson, quiz, notes and progress are deleted.
            {plan.notion?.autoSync
              ? " Its row in Notion is moved to the trash."
              : ""}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep it</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={() =>
              remove.mutate(
                { planId: plan.id, topicId: topic.id },
                { onSuccess: removed }
              )
            }
          >
            Remove
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
