"use client"

import { useState } from "react"
import { CalendarClockIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"
import { useQuests } from "../hooks/use-quests"
import { addDays, capital, dayName, daysName, weekdayOf } from "../lib/days"
import { isTodo, xpOf, type Entry } from "../lib/quest"
import type { Quest, Step } from "../types"
import { AreaBadge } from "./area"

/** Ticks a step off, or a round of a routine. `item` is the step, or the day. */
export function Tick({
  quest,
  item,
  title,
  done,
  disabled,
}: {
  quest: Quest
  item: string
  title: string
  done: boolean
  disabled?: boolean
}) {
  const { store } = useQuests()
  return (
    <Checkbox
      checked={done}
      disabled={disabled}
      onCheckedChange={(next) => void store.tick(quest.id, item, next === true)}
      aria-label={`Done: ${title}`}
      className="size-5 rounded-full"
    />
  )
}

/** Giving a step another day: the usual ones at once, and any other in a small window. */
export function LaterMenu({
  quest,
  step,
}: {
  quest: Quest
  step: Pick<Step, "id" | "title" | "due" | "time">
}) {
  const { store, today } = useQuests()
  const [picking, setPicking] = useState(false)
  const move = (due: string | null, time = step.time) =>
    void store.move([{ quest: quest.id, step: step.id, due, time }])
  const saturday = addDays(today, (6 - weekdayOf(today) + 7) % 7 || 7)
  const monday = addDays(today, (1 - weekdayOf(today) + 7) % 7 || 7)
  const days: [string, string][] = (
    [
      ["Today", today],
      ["Tomorrow", addDays(today, 1)],
      ["At the weekend", saturday],
      ["Next Monday", monday],
    ] as [string, string][]
  ).filter(
    ([, day], index, all) =>
      day !== step.due && all.findIndex(([, one]) => one === day) === index
  )
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            className="text-muted-foreground"
            aria-label={`Another day for ${step.title}`}
            title="Another day"
          >
            <CalendarClockIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {days.map(([name, day]) => (
            <DropdownMenuItem key={day} onSelect={() => move(day)}>
              {name}
            </DropdownMenuItem>
          ))}
          <DropdownMenuItem
            aria-haspopup="dialog"
            onSelect={() => setPicking(true)}
          >
            Another day…
          </DropdownMenuItem>
          {step.due && (
            <DropdownMenuItem onSelect={() => move(null)}>
              No day for now
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={picking} onOpenChange={setPicking}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Another day</DialogTitle>
            <DialogDescription>{step.title}</DialogDescription>
          </DialogHeader>
          <form
            className="contents"
            onSubmit={(event) => {
              event.preventDefault()
              const given = new FormData(event.currentTarget)
              const due = String(given.get("due") ?? "")
              if (!due) return
              move(due, String(given.get("time") ?? "") || null)
              setPicking(false)
            }}
          >
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="another-day">Day</Label>
                <Input
                  id="another-day"
                  name="due"
                  type="date"
                  required
                  min={today}
                  defaultValue={step.due && step.due > today ? step.due : today}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="another-time">Time, if it has one</Label>
                <Input
                  id="another-time"
                  name="time"
                  type="time"
                  defaultValue={step.time ?? ""}
                />
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setPicking(false)}
              >
                Cancel
              </Button>
              <Button type="submit">Move it</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}

/** Something that is due: ticking it off, looking at its quest, or giving it another day. */
export function EntryRow({
  entry,
  showDay,
}: {
  entry: Entry
  showDay?: boolean
}) {
  const { today, open } = useQuests()
  const { quest, kind, item, title, day, time, done } = entry
  const late = kind === "step" && !done && day < today
  const isPart = quest.title !== title
  const facts = [
    (showDay || late) && capital(dayName(day, today)),
    time,
    kind === "finish" ? "The last day for it" : isPart && quest.title,
    quest.routine && capital(daysName(quest.routine.days)),
  ].filter((fact) => typeof fact === "string" && fact)
  return (
    <li className="flex items-center gap-3 px-4 py-2.5">
      {kind === "finish" ? (
        <span aria-hidden className="size-5 shrink-0" />
      ) : (
        <Tick
          quest={quest}
          item={item}
          title={title}
          done={done}
          // A round that hasn't come yet can't be done.
          disabled={kind === "routine" && day > today}
        />
      )}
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
          {title}
        </span>
        {facts.length > 0 && (
          <span
            className={cn(
              "block truncate text-xs text-muted-foreground",
              late && "text-destructive"
            )}
          >
            {facts.join(" · ")}
          </span>
        )}
      </button>
      {!done && kind !== "finish" && (
        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
          +{xpOf(quest)} XP
        </span>
      )}
      {kind === "step" && !done ? (
        <LaterMenu quest={quest} step={{ id: item, title, due: day, time }} />
      ) : (
        // Keeps the points of all rows in one line.
        !done && kind === "routine" && <span aria-hidden className="size-7" />
      )}
      <AreaBadge
        area={quest.area}
        className={cn("hidden size-8 sm:flex", isTodo(quest) && "opacity-70")}
      />
    </li>
  )
}
