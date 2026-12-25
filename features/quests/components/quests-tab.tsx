"use client"

import { useState } from "react"
import {
  CalendarCheckIcon,
  CalendarX2Icon,
  FlameIcon,
  PauseIcon,
} from "lucide-react"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Meter } from "@/features/learning/components/figures"
import { cn } from "@/lib/utils"
import { useQuests } from "../hooks/use-quests"
import { capital, dayName, daysName } from "../lib/days"
import { doneSteps, isTodo, nextStep, routineRun, xpOf } from "../lib/quest"
import { whenOf } from "../lib/quick-add"
import { AREA_IDS, AREAS, type AreaId } from "../options"
import type { Quest } from "../types"
import { AreaBadge } from "./area"
import { LaterMenu, Tick } from "./entry-row"
import { ReadyMade } from "./ready-made"

const STATES = {
  active: { label: "Going on", none: "Nothing is going on at the moment." },
  paused: { label: "Paused", none: "Nothing is paused." },
  done: { label: "Finished", none: "Nothing is finished yet. It will be." },
} as const
type State = keyof typeof STATES

/** Whether it is in Google Calendar, and whether that missed something. */
function CalendarMark({ calendar }: Pick<Quest, "calendar">) {
  if (!calendar) return null
  return calendar.problem ? (
    <CalendarX2Icon
      role="img"
      aria-label="Your calendar missed a change"
      className="size-4 shrink-0 text-destructive"
    />
  ) : (
    <CalendarCheckIcon
      role="img"
      aria-label="In your calendar"
      className="size-4 shrink-0 text-muted-foreground"
    />
  )
}

function QuestCard({ quest }: { quest: Quest }) {
  const { open, today } = useQuests()
  const { title, area, routine, due, steps, status, finished, calendar } = quest
  const next = nextStep(quest)
  const run = routineRun(quest, today)
  const facts =
    status === "done"
      ? `Finished ${finished ? dayName(finished, today) : ""}`
      : routine
        ? capital(
            [daysName(routine.days), routine.time].filter(Boolean).join(", ")
          )
        : due
          ? `Done by ${dayName(due, today)}`
          : AREAS[area].label
  return (
    <li>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => open(quest.id)}
        className="flex h-full w-full flex-col gap-3 rounded-xl border bg-card p-4 text-left transition-colors outline-none hover:border-primary/60 focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <span className="flex w-full items-start gap-3">
          <AreaBadge area={area} />
          <span className="min-w-0 flex-1">
            <span className="block font-medium break-words">{title}</span>
            <span
              className={cn(
                "block text-xs text-muted-foreground",
                due && due < today && status === "active" && "text-destructive"
              )}
            >
              {facts}
            </span>
          </span>
          {status === "paused" && (
            <PauseIcon
              role="img"
              aria-label="Paused"
              className="size-4 shrink-0 text-muted-foreground"
            />
          )}
          <CalendarMark calendar={calendar} />
        </span>
        {routine ? (
          <span className="mt-auto flex items-center gap-1.5 text-xs text-muted-foreground">
            <FlameIcon
              aria-hidden
              className={cn("size-4", run > 0 && "text-chart-4")}
            />
            {run > 0
              ? `${run} time${run === 1 ? "" : "s"} in a row`
              : `+${xpOf(quest)} XP each time`}
          </span>
        ) : (
          <span className="mt-auto block w-full space-y-2">
            <Meter
              value={doneSteps(quest)}
              max={steps.length}
              label="Steps done"
              className="h-1.5"
            />
            <span className="flex items-baseline justify-between gap-3 text-xs text-muted-foreground">
              <span className="min-w-0 truncate">
                {next
                  ? `Next: ${next.title}${next.due ? ` · ${dayName(next.due, today)}` : ""}`
                  : "All steps are done"}
              </span>
              <span className="shrink-0 tabular-nums">
                {doneSteps(quest)}/{steps.length}
              </span>
            </span>
          </span>
        )}
      </button>
    </li>
  )
}

/** One thing to do, which needs no more than a line. */
function TodoRow({ quest }: { quest: Quest }) {
  const { open, today } = useQuests()
  const [step] = quest.steps
  const done = step.done !== null
  const late = !done && step.due !== null && step.due < today
  return (
    <li className="flex items-center gap-3 px-4 py-2.5">
      <Tick
        quest={quest}
        item={step.id}
        title={quest.title}
        done={done}
        disabled={quest.status === "paused"}
      />
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => open(quest.id)}
        className="min-w-0 flex-1 rounded-md text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <span
          className={cn(
            "block text-sm font-medium break-words",
            done && "text-muted-foreground line-through"
          )}
        >
          {quest.title}
        </span>
        <span
          className={cn(
            "block text-xs text-muted-foreground",
            late && "text-destructive"
          )}
        >
          {done
            ? `Done ${dayName(step.done!, today)}`
            : capital(whenOf(quest, today))}
        </span>
      </button>
      <CalendarMark calendar={quest.calendar} />
      {!done && <LaterMenu quest={quest} step={step} />}
      <AreaBadge area={quest.area} className="hidden size-8 sm:flex" />
    </li>
  )
}

/** What comes first: the nearest day, and the last one that was finished. */
const order = (quest: Quest) =>
  quest.status === "done"
    ? // Turned around, as the newest goes first.
      String(99999999 - Number((quest.finished ?? "").replaceAll("-", "")))
    : (nextStep(quest)?.due ?? quest.due ?? (quest.routine ? "0" : "9999"))

/** All quests: what is going on, what waits, and what is finished. */
export function QuestsTab() {
  const { board } = useQuests()
  const [state, setState] = useState<State>("active")
  const [area, setArea] = useState<AreaId | "">("")
  const { quests } = board
  const areas = AREA_IDS.filter((id) => quests.some(({ area }) => area === id))
  // The last quest of a part of life may just have been deleted.
  const inArea = areas.includes(area as AreaId) ? area : ""
  const count = (one: State) =>
    quests.filter(({ status }) => status === one).length
  const shown = quests
    .filter(
      (quest) => quest.status === state && (!inArea || quest.area === inArea)
    )
    .sort((a, b) => order(a).localeCompare(order(b)))
  const [large, small] = [
    shown.filter((quest) => !isTodo(quest)),
    shown.filter(isTodo),
  ]
  return (
    <div className="space-y-6">
      {quests.length > 0 && (
        <section aria-label="Your quests" className="space-y-4">
          <div
            data-pika="free"
            className="flex flex-wrap items-center justify-between gap-3"
          >
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              aria-label="Which quests"
              value={state}
              onValueChange={(next) => next && setState(next as State)}
            >
              {(Object.keys(STATES) as State[]).map((one) => (
                <ToggleGroupItem key={one} value={one}>
                  {STATES[one].label}
                  <span className="text-muted-foreground tabular-nums">
                    {count(one)}
                  </span>
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            {areas.length > 1 && (
              <NativeSelect
                size="sm"
                aria-label="Part of life"
                value={inArea}
                onChange={({ target }) => setArea(target.value as AreaId | "")}
              >
                <NativeSelectOption value="">All of life</NativeSelectOption>
                {areas.map((id) => (
                  <NativeSelectOption key={id} value={id}>
                    {AREAS[id].label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            )}
          </div>
          {!shown.length && (
            <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
              {STATES[state].none}
            </p>
          )}
          {large.length > 0 && (
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {large.map((quest) => (
                <QuestCard key={quest.id} quest={quest} />
              ))}
            </ul>
          )}
          {small.length > 0 && (
            <div>
              {large.length > 0 && (
                <h2 className="mb-2 text-sm font-medium">Small things</h2>
              )}
              <ul className="divide-y rounded-xl border bg-card">
                {small.map((quest) => (
                  <TodoRow key={quest.id} quest={quest} />
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
      <section aria-labelledby="ready-made" className="space-y-3">
        <div>
          <h2 id="ready-made" className="font-medium">
            Ready-made quests
          </h2>
          <p className="text-sm text-muted-foreground">
            With their steps and days. You can change all of it first.
          </p>
        </div>
        <ReadyMade />
      </section>
    </div>
  )
}
