"use client"

import { useState, type FormEvent } from "react"
import { useRouter } from "next/navigation"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { SparklesIcon } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useTRPC } from "@/trpc/client"
import type { PlanStart } from "../lib/plan-start"
import { DEPTHS, LEVELS, PLAN_LIMITS, SUBJECT_IDEAS } from "../options"
import type { Depth, LearningPlan, Level } from "../types"
import { AiPicker, useLearningAi } from "./ai-picker"
import { learningPost } from "./api"
import { useToday } from "./use-today"

function Choices<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: Record<T, { label: string; hint: string }>
  onChange: (value: T) => void
}) {
  return (
    <div className="space-y-1.5">
      <p className="text-sm font-medium">{label}</p>
      <ToggleGroup
        type="single"
        variant="outline"
        size="sm"
        spacing={0}
        className="w-full"
        value={value}
        onValueChange={(next) => next && onChange(next as T)}
        aria-label={label}
      >
        {(Object.keys(options) as T[]).map((key) => (
          <ToggleGroupItem key={key} value={key} className="flex-1">
            {options[key].label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <p className="text-xs text-muted-foreground">{options[value].hint}</p>
    </div>
  )
}

/**
 * "What do you want to learn?": the subject and the targets, sent to the chosen AI for a roadmap. `start` is what a
 * link has filled in already.
 */
export function NewPlanForm({
  start,
  onCancel,
}: {
  start?: PlanStart | null
  onCancel?: () => void
}) {
  const router = useRouter()
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const today = useToday()
  const ai = useLearningAi()
  const [subject, setSubject] = useState(start?.subject ?? "")
  const [level, setLevel] = useState<Level>(start?.level ?? "beginner")
  const [depth, setDepth] = useState<Depth>(start?.depth ?? "standard")
  const [hours, setHours] = useState(String(start?.hours ?? 5))
  const [targetDate, setTargetDate] = useState(start?.targetDate ?? "")
  const [goal, setGoal] = useState(start?.goal ?? "")
  const [known, setKnown] = useState("")

  const create = useMutation({
    mutationFn: () =>
      learningPost<{ plan: LearningPlan }>("plans", {
        subject: subject.trim(),
        goal,
        known,
        level,
        depth,
        weeklyHours: Number(hours),
        targetDate: targetDate || null,
        ai: ai.settings,
        today,
      }),
    onSuccess: ({ plan }) => {
      ai.remember()
      queryClient.setQueryData(
        trpc.learning.get.queryKey({ planId: plan.id }),
        plan
      )
      void queryClient.invalidateQueries(trpc.learning.list.queryFilter())
      router.push(`/campaigns/learning/${plan.id}`)
    },
    onError: (error) =>
      toast.error("Could not build the roadmap", {
        description: error.message,
      }),
  })

  const weekly = Number(hours)
  const ready =
    subject.trim().length >= 2 &&
    weekly >= PLAN_LIMITS.minHours &&
    weekly <= PLAN_LIMITS.maxHours &&
    (!targetDate || targetDate >= today) &&
    Boolean(ai.settings) &&
    Boolean(today)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (ready && !create.isPending) create.mutate()
  }

  return (
    <form onSubmit={submit} className="space-y-5 rounded-xl border bg-card p-5">
      <div className="space-y-2">
        <Label htmlFor="learn-subject" className="text-base font-semibold">
          What do you want to learn?
        </Label>
        <Input
          id="learn-subject"
          value={subject}
          onChange={(event) => setSubject(event.target.value)}
          maxLength={PLAN_LIMITS.subject}
          placeholder="Any subject: a language, a skill, an exam, a technology…"
          className="h-11 text-base"
          autoComplete="off"
        />
        <div data-pika="free" className="flex flex-wrap gap-1.5">
          {SUBJECT_IDEAS.map((idea) => (
            <button
              key={idea}
              type="button"
              onClick={() => setSubject(idea)}
              className="rounded-full border px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              {idea}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Choices
          label="Your level"
          value={level}
          options={LEVELS}
          onChange={setLevel}
        />
        <Choices
          label="Depth"
          value={depth}
          options={DEPTHS}
          onChange={setDepth}
        />
        <div className="space-y-1.5">
          <Label htmlFor="learn-hours">Hours a week</Label>
          <Input
            id="learn-hours"
            type="number"
            inputMode="decimal"
            min={PLAN_LIMITS.minHours}
            max={PLAN_LIMITS.maxHours}
            step={0.5}
            value={hours}
            onChange={(event) => setHours(event.target.value)}
          />
          <p className="text-xs text-muted-foreground">Sets your daily goal</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="learn-date">Finish by (optional)</Label>
          <Input
            id="learn-date"
            type="date"
            min={today || undefined}
            value={targetDate}
            onChange={(event) => setTargetDate(event.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            A target date to stay on track
          </p>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="learn-goal">Your goal (optional)</Label>
          <Textarea
            id="learn-goal"
            value={goal}
            onChange={(event) => setGoal(event.target.value)}
            maxLength={PLAN_LIMITS.goal}
            placeholder="e.g. Build and ship a REST API at work"
            rows={2}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="learn-known">What you already know (optional)</Label>
          <Textarea
            id="learn-known"
            value={known}
            onChange={(event) => setKnown(event.target.value)}
            maxLength={PLAN_LIMITS.known}
            placeholder="These are left out of the roadmap"
            rows={2}
          />
        </div>
      </div>

      <AiPicker ai={ai} idPrefix="new-plan" />

      <div className="flex flex-wrap items-center justify-end gap-2">
        {create.isPending && (
          <p className="mr-auto text-sm text-muted-foreground">
            Designing your roadmap. This can take up to a minute.
          </p>
        )}
        {onCancel && (
          <Button
            type="button"
            variant="ghost"
            onClick={onCancel}
            disabled={create.isPending}
          >
            Cancel
          </Button>
        )}
        <Button type="submit" disabled={!ready || create.isPending}>
          {create.isPending ? <Spinner /> : <SparklesIcon />}
          Build my roadmap
        </Button>
      </div>
    </form>
  )
}
