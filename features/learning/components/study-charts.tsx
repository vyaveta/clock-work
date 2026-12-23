"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { addDays, duration, longDay, shortDay, weekStart } from "../lib/dates"
import { dailyGoal, minutesBetween } from "../lib/schedule"
import type { ActivityDay } from "../types"
import { Panel } from "./figures"

/** A plan's study time: by week against the weekly goal, and by day. Each has a table of the same numbers. */

const WEEKS = 8
const HEAT_WEEKS = 18

/** The first round number of minutes at or above `max`, in halves of an hour or more. */
function axisTop(max: number) {
  const steps = [
    30, 60, 120, 180, 240, 300, 360, 480, 600, 720, 900, 1200, 1800, 2400, 3000,
    4800,
  ]
  return steps.find((step) => step >= max) ?? Math.ceil(max / 1200) * 1200
}

const axisLabel = (minutes: number) =>
  minutes >= 60 ? `${+(minutes / 60).toFixed(1)} h` : `${minutes} m`

export function WeeklyChart({
  planId,
  weeklyHours,
  activity,
  today,
}: {
  planId: string
  weeklyHours: number
  activity: ActivityDay[]
  today: string
}) {
  const [table, setTable] = useState(false)
  const [pointed, setPointed] = useState<number | null>(null)
  const goal = Math.round(weeklyHours * 60)
  const weeks = Array.from({ length: WEEKS }, (_, index) => {
    const start = addDays(weekStart(today), (index - WEEKS + 1) * 7)
    return {
      start,
      minutes: minutesBetween(activity, planId, start, addDays(start, 6)),
    }
  })
  const top = axisTop(Math.max(goal, ...weeks.map((week) => week.minutes)))
  const readout = weeks[pointed ?? WEEKS - 1]

  return (
    <Panel
      title="Time studied each week"
      hint={`Week of ${shortDay(readout.start)}: ${duration(readout.minutes)}`}
      action={
        <Button
          variant="ghost"
          size="xs"
          onClick={() => setTable(!table)}
          aria-pressed={table}
          data-pika="free"
        >
          {table ? "Chart" : "Table"}
        </Button>
      }
    >
      {table ? (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th className="pb-1 font-medium">Week of</th>
              <th className="pb-1 text-right font-medium">Studied</th>
              <th className="pb-1 text-right font-medium">Goal</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {weeks.map((week) => (
              <tr key={week.start} className="border-t">
                <td className="py-1">{longDay(week.start)}</td>
                <td className="py-1 text-right">{duration(week.minutes)}</td>
                <td className="py-1 text-right">{duration(goal)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="flex gap-2">
          <div className="relative h-40 w-9 shrink-0 text-right text-[11px] text-muted-foreground tabular-nums">
            <span className="absolute -top-1.5 right-0">{axisLabel(top)}</span>
            <span className="absolute top-1/2 right-0 -translate-y-1/2">
              {axisLabel(top / 2)}
            </span>
            <span className="absolute right-0 -bottom-1.5">0</span>
          </div>
          <div className="min-w-0 flex-1">
            <div className="relative h-40 border-b">
              <div className="absolute inset-x-0 top-0 border-t border-border" />
              <div className="absolute inset-x-0 top-1/2 border-t border-border" />
              <div
                data-pika="free"
                className="relative flex h-full items-end justify-around gap-0.5"
              >
                {weeks.map((week, index) => (
                  <button
                    key={week.start}
                    type="button"
                    aria-label={`Week of ${longDay(week.start)}: ${duration(week.minutes)}`}
                    onMouseEnter={() => setPointed(index)}
                    onMouseLeave={() => setPointed(null)}
                    onFocus={() => setPointed(index)}
                    onBlur={() => setPointed(null)}
                    className="group flex h-full flex-1 items-end justify-center outline-none"
                  >
                    <span
                      className={cn(
                        "w-full max-w-6 rounded-t-[4px] bg-primary group-hover:bg-primary/80 group-focus-visible:ring-3 group-focus-visible:ring-ring/50",
                        !week.minutes && "rounded-none"
                      )}
                      style={{ height: `${(week.minutes / top) * 100}%` }}
                    />
                  </button>
                ))}
              </div>
              {/* The weekly goal, over the bars, named at its end. */}
              <div
                className="pointer-events-none absolute inset-x-0 border-t-[1.5px] border-dashed border-muted-foreground"
                style={{ bottom: `${(goal / top) * 100}%` }}
              >
                <span className="absolute -top-4 right-0 bg-card px-1 text-[11px] text-muted-foreground">
                  Goal {duration(goal)}
                </span>
              </div>
            </div>
            <div className="mt-1 flex justify-around text-[11px] text-muted-foreground">
              {weeks.map((week, index) => (
                // Every other week is named, so a name may run into its neighbours' room.
                <span
                  key={week.start}
                  className="flex min-w-0 flex-1 justify-center whitespace-nowrap"
                >
                  {index % 2 === (WEEKS - 1) % 2 ? shortDay(week.start) : ""}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
    </Panel>
  )
}

// One hue from the card to the accent: more time, deeper colour.
const HEAT = [
  "var(--muted)",
  "color-mix(in oklch, var(--primary) 30%, var(--card))",
  "color-mix(in oklch, var(--primary) 52%, var(--card))",
  "color-mix(in oklch, var(--primary) 76%, var(--card))",
  "var(--primary)",
]

/** Which of the five shades a day's minutes are, against the daily goal. */
const level = (minutes: number, goal: number) =>
  !minutes
    ? 0
    : minutes < goal / 2
      ? 1
      : minutes < goal
        ? 2
        : minutes < goal * 1.5
          ? 3
          : 4

export function StudyCalendarGrid({
  planId,
  weeklyHours,
  activity,
  today,
}: {
  planId: string
  weeklyHours: number
  activity: ActivityDay[]
  today: string
}) {
  const [table, setTable] = useState(false)
  const [pointed, setPointed] = useState<string | null>(null)
  const goal = dailyGoal(weeklyHours)
  const minutes = new Map(
    activity.map((day) => [day.date, day.byPlan[planId] ?? 0])
  )
  const first = addDays(weekStart(today), -(HEAT_WEEKS - 1) * 7)
  const weeks = Array.from({ length: HEAT_WEEKS }, (_, week) =>
    Array.from({ length: 7 }, (_, day) => addDays(first, week * 7 + day))
  )
  const studied = weeks.flat().filter((day) => (minutes.get(day) ?? 0) > 0)
  const shown = pointed ?? today

  return (
    <Panel
      title="Days studied"
      hint={`${longDay(shown)}: ${duration(minutes.get(shown) ?? 0)}`}
      action={
        <Button
          variant="ghost"
          size="xs"
          onClick={() => setTable(!table)}
          aria-pressed={table}
          data-pika="free"
        >
          {table ? "Chart" : "Table"}
        </Button>
      }
    >
      {table ? (
        studied.length ? (
          <div className="max-h-48 overflow-y-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="pb-1 font-medium">Day</th>
                  <th className="pb-1 text-right font-medium">Studied</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {studied.toReversed().map((day) => (
                  <tr key={day} className="border-t">
                    <td className="py-1">{longDay(day)}</td>
                    <td className="py-1 text-right">
                      {duration(minutes.get(day) ?? 0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            No study time yet in the last {HEAT_WEEKS} weeks.
          </p>
        )
      ) : (
        <div className="overflow-x-auto pb-1">
          <div
            className="flex w-fit gap-[3px]"
            role="img"
            aria-label={`${studied.length} days studied in the last ${HEAT_WEEKS} weeks`}
          >
            {weeks.map((week) => (
              <div key={week[0]} className="flex flex-col gap-[3px]">
                {week.map((day) => (
                  <span
                    key={day}
                    onMouseEnter={() => setPointed(day)}
                    onMouseLeave={() => setPointed(null)}
                    className={cn(
                      "size-3.5 rounded-[3px]",
                      day > today && "invisible",
                      day === today && "ring-1 ring-foreground/40"
                    )}
                    style={{
                      background: HEAT[level(minutes.get(day) ?? 0, goal)],
                    }}
                  />
                ))}
              </div>
            ))}
          </div>
          <div className="mt-2 flex items-center gap-1 text-[11px] text-muted-foreground">
            Less
            {HEAT.map((color) => (
              <span
                key={color}
                className="size-3 rounded-[3px]"
                style={{ background: color }}
              />
            ))}
            More (full colour: {duration(Math.round(goal * 1.5))} or more)
          </div>
        </div>
      )}
    </Panel>
  )
}
