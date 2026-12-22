"use client"

import { useEffect, useMemo, useSyncExternalStore } from "react"
import { useMutation } from "@tanstack/react-query"
import { PauseIcon, PlayIcon, TimerIcon, XIcon } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { useTRPC } from "@/trpc/client"
import { duration } from "../lib/dates"
import { PLAN_LIMITS } from "../options"
import { saving, type Keep } from "./use-plan"

/**
 * A focus timer for the topic being studied. It is kept in the browser, so it keeps counting across tabs, pages and
 * reloads until it is logged or thrown away.
 */
export type FocusTimer = {
  planId: string
  topicId: string
  title: string
  /** When the running stretch started, or null while paused. */
  startedAt: number | null
  /** Milliseconds from earlier stretches. */
  before: number
}

const KEY = "learning-timer"
/** A nudge to rest after this long. */
const BREAK_AFTER_MINUTES = 25
const listeners = new Set<() => void>()

function subscribe(onChange: () => void) {
  listeners.add(onChange)
  window.addEventListener("storage", onChange)
  return () => {
    listeners.delete(onChange)
    window.removeEventListener("storage", onChange)
  }
}

function write(timer: FocusTimer | null) {
  if (timer) localStorage.setItem(KEY, JSON.stringify(timer))
  else localStorage.removeItem(KEY)
  listeners.forEach((listener) => listener())
}

const elapsed = (timer: FocusTimer, now: number) =>
  timer.before + (timer.startedAt ? Math.max(0, now - timer.startedAt) : 0)

const everySecond = (onChange: () => void) => {
  const id = setInterval(onChange, 1000)
  return () => clearInterval(id)
}
/** The time to the second, for counting. */
const useNow = () =>
  useSyncExternalStore(
    everySecond,
    () => Math.floor(Date.now() / 1000) * 1000,
    () => 0
  )

export function useFocusTimer() {
  const raw = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(KEY),
    () => null
  )
  const timer = useMemo(() => {
    try {
      return raw ? (JSON.parse(raw) as FocusTimer) : null
    } catch {
      return null
    }
  }, [raw])
  return {
    timer,
    start: (planId: string, topicId: string, title: string) =>
      write({ planId, topicId, title, startedAt: Date.now(), before: 0 }),
    pause: () =>
      timer &&
      write({ ...timer, before: elapsed(timer, Date.now()), startedAt: null }),
    resume: () => timer && write({ ...timer, startedAt: Date.now() }),
    clear: () => write(null),
  }
}

const clock = (seconds: number) => {
  const hours = Math.floor(seconds / 3600)
  const minutes = String(Math.floor((seconds % 3600) / 60)).padStart(
    hours ? 2 : 1,
    "0"
  )
  const rest = String(seconds % 60).padStart(2, "0")
  return hours ? `${hours}:${minutes}:${rest}` : `${minutes}:${rest}`
}

const toMinutes = (ms: number) =>
  Math.min(PLAN_LIMITS.logMinutes, Math.max(1, Math.round(ms / 60_000)))

/** Starts the timer on a topic, logging whatever another one had counted first. */
export function useStartFocus(keep: Keep, today: string) {
  const trpc = useTRPC()
  const { timer, start } = useFocusTimer()
  const log = useMutation(
    trpc.learning.logTime.mutationOptions(
      saving(keep, "Could not log your time")
    )
  )
  return (planId: string, topicId: string, title: string) => {
    if (timer && timer.topicId === topicId && timer.planId === planId) return
    if (timer && today && elapsed(timer, Date.now()) >= 60_000) {
      const minutes = toMinutes(elapsed(timer, Date.now()))
      log.mutate({
        planId: timer.planId,
        topicId: timer.topicId,
        minutes,
        today,
      })
      toast.success(`Logged ${duration(minutes)} on ${timer.title}`)
    }
    start(planId, topicId, title)
  }
}

export function TimerControls({
  planId,
  keep,
  today,
  className,
}: {
  planId: string
  keep: Keep
  today: string
  className?: string
}) {
  const trpc = useTRPC()
  const { timer, pause, resume, clear } = useFocusTimer()
  const now = useNow()
  const log = useMutation(
    trpc.learning.logTime.mutationOptions(
      saving(keep, "Could not log your time")
    )
  )
  const shown = timer && timer.planId === planId ? timer : null
  const ms = shown ? elapsed(shown, now) : 0
  const minutes = Math.floor(ms / 60_000)

  useEffect(() => {
    if (shown?.startedAt && minutes === BREAK_AFTER_MINUTES)
      toast(`${BREAK_AFTER_MINUTES} minutes of focus done`, {
        id: "learning-break",
        description: "A short break helps it stick.",
      })
  }, [minutes, shown?.startedAt])

  if (!shown) return null

  const finish = () => {
    const value = toMinutes(ms)
    log.mutate(
      { planId, topicId: shown.topicId, minutes: value, today },
      {
        onSuccess: () => {
          clear()
          toast.success(`Logged ${duration(value)} on ${shown.title}`)
        },
      }
    )
  }

  return (
    <div className={cn("flex items-center gap-2", className)}>
      <TimerIcon className="size-4 shrink-0 text-primary" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs text-muted-foreground">{shown.title}</p>
        <p className="font-mono text-sm font-medium tabular-nums">
          {clock(Math.floor(ms / 1000))}
        </p>
      </div>
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={shown.startedAt ? pause : resume}
        aria-label={shown.startedAt ? "Pause the timer" : "Resume the timer"}
      >
        {shown.startedAt ? <PauseIcon /> : <PlayIcon />}
      </Button>
      <Button size="sm" onClick={finish} disabled={log.isPending || !today}>
        Stop and log
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={clear}
        aria-label="Throw the time away"
      >
        <XIcon />
      </Button>
    </div>
  )
}

/** The running timer, floating over the plan's tabs. */
export function FocusPill({
  planId,
  keep,
  today,
}: {
  planId: string
  keep: Keep
  today: string
}) {
  const { timer } = useFocusTimer()
  if (timer?.planId !== planId) return null
  return (
    <div className="fixed right-4 bottom-4 z-40 w-[min(22rem,calc(100vw-2rem))] rounded-xl border bg-popover p-3 shadow-lg">
      <TimerControls planId={planId} keep={keep} today={today} />
    </div>
  )
}
