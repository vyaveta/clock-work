"use client"

import { useState, type FormEvent } from "react"
import { useMutation } from "@tanstack/react-query"
import { NotebookPenIcon, PlusIcon, SearchIcon } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { cn } from "@/lib/utils"
import { useTRPC } from "@/trpc/client"
import { duration, shortDay } from "../lib/dates"
import { topicNumbers } from "../lib/roadmap"
import { isLocked, progressOf } from "../lib/schedule"
import { PLAN_LIMITS } from "../options"
import type { LearningPlan, Module, Topic, TopicStatus } from "../types"
import { Meter } from "./figures"
import { DIFFICULTY_LABEL, STATUS_LABEL, StatusIcon } from "./status"
import { saving, type Keep } from "./use-plan"

type Filter = "all" | TopicStatus

/** Every module and topic as a list, with search, filters and quick ticking off. */
export function Syllabus({
  plan,
  today,
  keep,
  onOpen,
}: {
  plan: LearningPlan
  today: string
  keep: Keep
  onOpen: (topicId: string) => void
}) {
  const trpc = useTRPC()
  const [query, setQuery] = useState("")
  const [filter, setFilter] = useState<Filter>("all")
  const setStatus = useMutation(
    trpc.learning.setStatus.mutationOptions(saving(keep, "Could not save that"))
  )
  const byId = new Map(plan.topics.map((topic) => [topic.id, topic]))
  const numbers = topicNumbers(plan)
  const words = query.trim().toLowerCase()
  const matches = (topic: Topic) =>
    (filter === "all" || topic.status === filter) &&
    (!words || `${topic.title} ${topic.summary}`.toLowerCase().includes(words))
  const narrowed = Boolean(words) || filter !== "all"
  const shown = plan.modules.filter(
    (module) =>
      !narrowed ||
      plan.topics.some(
        (topic) => topic.moduleId === module.id && matches(topic)
      )
  )

  const toggle = (topic: Topic) => {
    if (!today) return
    const status =
      topic.status === "done" ? (topic.studied ? "learning" : "todo") : "done"
    setStatus.mutate({ planId: plan.id, topicId: topic.id, status, today })
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-56 flex-1">
          <SearchIcon className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search topics"
            aria-label="Search topics"
            className="pl-9"
          />
        </div>
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          spacing={0}
          value={filter}
          onValueChange={(value) => value && setFilter(value as Filter)}
          aria-label="Show topics"
        >
          <ToggleGroupItem value="all">All</ToggleGroupItem>
          {(Object.keys(STATUS_LABEL) as TopicStatus[]).map((status) => (
            <ToggleGroupItem key={status} value={status}>
              {STATUS_LABEL[status]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>

      {!shown.length && (
        <p className="py-8 text-center text-sm text-muted-foreground">
          No topics match.
        </p>
      )}

      {shown.map((module) => {
        const index = plan.modules.indexOf(module)
        const topics = plan.topics.filter(
          (topic) => topic.moduleId === module.id
        )
        const progress = progressOf(topics)
        const due = plan.schedule[module.id]
        const late = Boolean(
          today && due && due < today && progress.done < progress.total
        )
        return (
          <section
            key={module.id}
            className="overflow-hidden rounded-xl border bg-card"
          >
            <header className="space-y-2 border-b p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">
                    Module {index + 1}
                  </p>
                  <h2 className="font-medium">{module.title}</h2>
                  {module.summary && (
                    <p className="mt-0.5 text-sm text-muted-foreground">
                      {module.summary}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {due && progress.done < progress.total && (
                    <Badge variant={late ? "destructive" : "outline"}>
                      {late ? "Was due" : "Finish by"} {shortDay(due)}
                    </Badge>
                  )}
                  <span className="text-xs text-muted-foreground">
                    {progress.done}/{progress.total}
                  </span>
                </div>
              </div>
              <Meter
                value={progress.percent}
                label={`${module.title} progress`}
                className="h-1.5"
              />
            </header>
            <ul className="divide-y">
              {topics.filter(matches).map((topic) => {
                const locked = isLocked(topic, byId)
                const reviewDue = Boolean(
                  today &&
                  topic.status === "done" &&
                  topic.review &&
                  topic.review.due <= today
                )
                return (
                  <li
                    key={topic.id}
                    className="flex items-start gap-2 px-2 py-1 transition-colors hover:bg-muted/50"
                  >
                    <button
                      type="button"
                      onClick={() => toggle(topic)}
                      disabled={setStatus.isPending}
                      aria-label={
                        topic.status === "done"
                          ? `Mark ${topic.title} as not done`
                          : `Mark ${topic.title} as done`
                      }
                      className="mt-1 grid size-8 shrink-0 place-items-center rounded-md outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      <StatusIcon
                        status={topic.status}
                        locked={locked}
                        className="size-5"
                      />
                    </button>
                    <button
                      type="button"
                      aria-haspopup="dialog"
                      onClick={() => onOpen(topic.id)}
                      className="min-w-0 flex-1 rounded-md px-1 py-1.5 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {numbers.get(topic.id)}
                        </span>
                        <span
                          className={cn(
                            "text-sm font-medium",
                            topic.status === "done" && "text-muted-foreground"
                          )}
                        >
                          {topic.title}
                        </span>
                        {reviewDue && (
                          <Badge variant="secondary">Review due</Badge>
                        )}
                        {topic.quiz && (
                          <Badge variant="outline">
                            Quiz {topic.quiz.best}%
                          </Badge>
                        )}
                        {topic.notes && (
                          <NotebookPenIcon
                            aria-label="Has notes"
                            className="size-3.5 text-muted-foreground"
                          />
                        )}
                      </span>
                      {topic.summary && (
                        <span className="mt-0.5 line-clamp-1 block text-xs text-muted-foreground">
                          {topic.summary}
                        </span>
                      )}
                    </button>
                    <span className="hidden shrink-0 self-center text-xs text-muted-foreground sm:block">
                      {duration(topic.minutes)} ·{" "}
                      {DIFFICULTY_LABEL[topic.difficulty - 1]}
                    </span>
                  </li>
                )
              })}
            </ul>
            {!narrowed && (
              <ModuleFooter plan={plan} module={module} keep={keep} />
            )}
          </section>
        )
      })}
    </div>
  )
}

/** The module's small project, and room to add a topic of one's own. */
function ModuleFooter({
  plan,
  module,
  keep,
}: {
  plan: LearningPlan
  module: Module
  keep: Keep
}) {
  const trpc = useTRPC()
  const [adding, setAdding] = useState(false)
  const [title, setTitle] = useState("")
  const [minutes, setMinutes] = useState("30")
  const add = useMutation(
    trpc.learning.addTopic.mutationOptions(
      saving(keep, "Could not add the topic")
    )
  )

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!title.trim()) return
    const value = Math.min(600, Math.max(5, Math.round(Number(minutes)) || 30))
    add.mutate(
      {
        planId: plan.id,
        moduleId: module.id,
        title: title.trim(),
        minutes: value,
      },
      {
        onSuccess: () => {
          setTitle("")
          setAdding(false)
        },
      }
    )
  }

  return (
    <footer className="space-y-2 border-t bg-muted/30 px-4 py-3">
      {module.project && (
        <p className="text-sm">
          <span className="font-medium">Mini project:</span>{" "}
          <span className="text-muted-foreground">{module.project}</span>
        </p>
      )}
      {adding ? (
        <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
          <Input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Topic to add"
            aria-label="Topic to add"
            maxLength={PLAN_LIMITS.subject}
            className="min-w-48 flex-1"
            autoFocus
          />
          <Input
            type="number"
            min={5}
            max={600}
            value={minutes}
            onChange={(event) => setMinutes(event.target.value)}
            aria-label="Minutes"
            className="w-24"
          />
          <span className="text-xs text-muted-foreground">minutes</span>
          <Button
            type="submit"
            size="sm"
            disabled={!title.trim() || add.isPending}
          >
            Add
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setAdding(false)}
          >
            Cancel
          </Button>
        </form>
      ) : (
        <Button variant="ghost" size="sm" onClick={() => setAdding(true)}>
          <PlusIcon />
          Add a topic
        </Button>
      )}
    </footer>
  )
}
