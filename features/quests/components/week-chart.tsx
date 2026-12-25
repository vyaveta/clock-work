"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Panel } from "@/features/learning/components/figures"
import { cn } from "@/lib/utils"
import { useQuests } from "../hooks/use-quests"
import { addDays, capital, dayName, weekdayOf } from "../lib/days"
import { DAY_NAMES } from "../options"

const DAYS = 7
/** The highest bar reaches this at least, so that one small thing doesn't look like a record. */
const LEAST = 60

/** What was earned on each of the last days, as bars or as a table of the same numbers. */
export function WeekChart() {
  const { board, today } = useQuests()
  const [table, setTable] = useState(false)
  const [pointed, setPointed] = useState<number | null>(null)
  const days = Array.from({ length: DAYS }, (_, index) => {
    const day = addDays(today, index - DAYS + 1)
    const found = board.days.find((one) => one.day === day)
    return { day, xp: found?.xp ?? 0, deeds: found?.deeds ?? 0 }
  })
  const top = Math.max(LEAST, ...days.map(({ xp }) => xp))
  const shown = days[pointed ?? DAYS - 1]
  const says = ({ day, xp, deeds }: (typeof days)[number]) =>
    `${capital(dayName(day, today))}: ${xp} XP, ${deeds} thing${deeds === 1 ? "" : "s"} done`
  if (days.every(({ xp }) => !xp))
    return (
      <Panel title="Your last 7 days">
        <p className="text-sm text-muted-foreground">
          Nothing yet. What you tick off shows up here.
        </p>
      </Panel>
    )
  return (
    <Panel
      title="Your last 7 days"
      hint={says(shown)}
      action={
        <Button
          variant="ghost"
          size="xs"
          onClick={() => setTable(!table)}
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
              <th className="pb-1 font-medium">Day</th>
              <th className="pb-1 text-right font-medium">Done</th>
              <th className="pb-1 text-right font-medium">XP</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {days.map(({ day, xp, deeds }) => (
              <tr key={day} className="border-t">
                <td className="py-1">{capital(dayName(day, today))}</td>
                <td className="py-1 text-right">{deeds}</td>
                <td className="py-1 text-right">{xp}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div data-pika="free" className="flex items-end gap-0.5">
          {days.map((one, index) => (
            <button
              key={one.day}
              type="button"
              aria-label={says(one)}
              onMouseEnter={() => setPointed(index)}
              onMouseLeave={() => setPointed(null)}
              onFocus={() => setPointed(index)}
              onBlur={() => setPointed(null)}
              className="group flex min-w-0 flex-1 flex-col items-center gap-1 outline-none"
            >
              <span className="flex h-24 w-full items-end justify-center border-b">
                <span
                  className={cn(
                    "w-full max-w-6 rounded-t-[4px] bg-primary group-hover:bg-primary/80 group-focus-visible:ring-3 group-focus-visible:ring-ring/50",
                    !one.xp && "rounded-none"
                  )}
                  style={{ height: `${(one.xp / top) * 100}%` }}
                />
              </span>
              <span
                className={cn(
                  "text-[11px] text-muted-foreground",
                  one.day === today && "font-medium text-foreground"
                )}
              >
                {DAY_NAMES[weekdayOf(one.day)].slice(0, 2)}
              </span>
            </button>
          ))}
        </div>
      )}
    </Panel>
  )
}
