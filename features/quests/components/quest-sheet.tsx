"use client"

import { useState } from "react"
import Link from "next/link"
import {
  ArrowRightIcon,
  BellIcon,
  BellOffIcon,
  CalendarCheckIcon,
  CalendarPlusIcon,
  CheckIcon,
  PauseIcon,
  PencilIcon,
  PlayIcon,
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
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Spinner } from "@/components/ui/spinner"
import { Meter } from "@/features/learning/components/figures"
import { duration } from "@/features/learning/lib/dates"
import { cn } from "@/lib/utils"
import { useQuests } from "../hooks/use-quests"
import { calendarEntries } from "../lib/calendar"
import {
  addDays,
  capital,
  dayName,
  daysName,
  longDay,
  weekdayOf,
} from "../lib/days"
import { draftOf } from "../lib/draft"
import {
  bonusOf,
  comesRound,
  doneSteps,
  isTodo,
  nextStep,
  routineRun,
  xpOf,
} from "../lib/quest"
import { AREAS, DAY_NAMES } from "../options"
import type { Quest, QuestLink } from "../types"
import { AreaBadge } from "./area"
import { LaterMenu, Tick } from "./entry-row"

/** Where in the app a quest goes on. */
function linkOf(link: QuestLink) {
  return link.to === "jobs"
    ? { href: "/campaigns/jobs", label: "Open my job search" }
    : {
        href: `/campaigns/learning?${new URLSearchParams({ new: "1", subject: link.subject })}`,
        label: `Make a learning plan for ${link.subject}`,
      }
}

function StepList({ quest }: { quest: Quest }) {
  const { today } = useQuests()
  const next = nextStep(quest)
  return (
    <ol className="divide-y rounded-xl border">
      {quest.steps.map((step) => {
        const { id, title, due, time, minutes, done } = step
        const late = !done && due !== null && due < today
        const facts = done
          ? [`Done ${dayName(done, today)}`]
          : [
              due && capital(dayName(due, today)),
              time,
              minutes && duration(minutes),
            ].filter(Boolean)
        return (
          <li key={id} className="flex items-center gap-3 px-3 py-2.5">
            <Tick quest={quest} item={id} title={title} done={done !== null} />
            <div className="min-w-0 flex-1">
              <p
                className={cn(
                  "break-words",
                  done && "text-muted-foreground line-through",
                  step === next && "font-medium"
                )}
              >
                {title}
              </p>
              {facts.length > 0 && (
                <p
                  className={cn(
                    "text-xs text-muted-foreground",
                    late && "text-destructive"
                  )}
                >
                  {facts.join(" · ")}
                </p>
              )}
            </div>
            {!done && <LaterMenu quest={quest} step={step} />}
          </li>
        )
      })}
    </ol>
  )
}

/** The most rounds that are shown of a routine. */
const ROUNDS = 14

function Rounds({ quest }: { quest: Quest }) {
  const { today, store } = useQuests()
  const { from, log } = quest.routine!
  const days: string[] = []
  for (let day = today; day >= from && days.length < ROUNDS; ) {
    if (comesRound(quest, day) || log.includes(day)) days.unshift(day)
    day = addDays(day, -1)
  }
  const run = routineRun(quest, today)
  if (!days.length)
    return (
      <p className="text-muted-foreground">
        It comes round for the first time soon. You tick it off then.
      </p>
    )
  return (
    <div className="space-y-2.5">
      <p>
        {run > 1
          ? `${run} times in a row.`
          : log.length
            ? `Done ${log.length} time${log.length === 1 ? "" : "s"}.`
            : "Not done yet."}{" "}
        <span className="text-muted-foreground">
          Did you forget to tick a day? Press it.
        </span>
      </p>
      <ul className="flex flex-wrap gap-2">
        {days.map((day) => {
          const done = log.includes(day)
          return (
            <li key={day}>
              <button
                type="button"
                aria-pressed={done}
                aria-label={`${DAY_NAMES[weekdayOf(day)]}, ${longDay(day)}`}
                title={longDay(day)}
                onClick={() => void store.tick(quest.id, day, !done)}
                className={cn(
                  "flex w-11 flex-col items-center gap-0.5 rounded-lg border py-1.5 text-xs outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                  done
                    ? "border-primary bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:border-primary/60",
                  day === today && !done && "border-primary text-foreground"
                )}
              >
                {DAY_NAMES[weekdayOf(day)].slice(0, 2)}
                {done ? (
                  <CheckIcon aria-hidden className="size-4" />
                ) : (
                  <span className="text-sm leading-4 tabular-nums">
                    {Number(day.slice(8))}
                  </span>
                )}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function Delete({ quest, onClose }: { quest: Quest; onClose: () => void }) {
  const { store } = useQuests()
  const events = Object.keys(quest.calendar?.events ?? {}).length
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="ghost" size="sm" className="text-muted-foreground">
          <Trash2Icon />
          Delete
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete “{quest.title}”?</AlertDialogTitle>
          <AlertDialogDescription>
            It goes with all of its steps
            {events > 0 && ", and out of your Google Calendar"}. The points you
            earned with it stay. This can&apos;t be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={() => {
              onClose()
              void store.remove(quest.id).then((gone) => {
                if (gone) toast.success(`Deleted: ${quest.title}`)
              })
            }}
          >
            Delete quest
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

function InCalendar({ quest }: { quest: Quest }) {
  const { calendar } = useQuests()
  const place = quest.calendar
  const has = calendarEntries(quest).length
  if (!place)
    return (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 flex-1 basis-48 text-muted-foreground">
          {has
            ? "Not in your Google Calendar."
            : "Give a step a day, and it can go into your Google Calendar."}
        </p>
        <Button
          size="sm"
          variant="outline"
          disabled={!has || calendar.busy !== null}
          onClick={() => calendar.add([quest])}
        >
          {calendar.busy ? <Spinner /> : <CalendarPlusIcon />}
          Add to calendar
        </Button>
      </div>
    )
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0 flex-1 basis-48">
        <p className="flex items-center gap-2">
          <CalendarCheckIcon
            aria-hidden
            className="size-4 shrink-0 text-primary"
          />
          In your Google Calendar
        </p>
        <p
          className={cn(
            "mt-0.5 text-xs text-muted-foreground",
            place.problem && "text-destructive"
          )}
        >
          {place.problem ??
            (quest.status === "paused"
              ? "What is still open comes back when you go on with it."
              : "It follows when you change something here.")}
        </p>
      </div>
      <div className="flex gap-2">
        {place.problem && (
          <Button
            size="sm"
            variant="outline"
            disabled={calendar.busy !== null}
            onClick={() => calendar.add([quest])}
          >
            {calendar.busy && <Spinner />}
            Try again
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          disabled={calendar.busy !== null}
          onClick={() => calendar.takeOut(quest)}
        >
          {calendar.busy && !place.problem && <Spinner />}
          Take out
        </Button>
      </div>
    </div>
  )
}

function Details({ quest, onClose }: { quest: Quest; onClose: () => void }) {
  const { today, store, write } = useQuests()
  const { title, why, area, status, due, routine, link, remind, steps } = quest
  const done = doneSteps(quest)
  const isPaused = status === "paused"
  const todo = isTodo(quest)
  const last = !todo && due
  const bonus = bonusOf(quest)
  const goesOn = link && linkOf(link)
  return (
    <>
      <SheetHeader className="border-b pr-12">
        <div className="flex items-start gap-3">
          <AreaBadge area={area} className="size-10" />
          <div className="min-w-0">
            <SheetTitle className="text-lg leading-snug break-words">
              {title}
            </SheetTitle>
            <SheetDescription className="break-words">
              {why || AREAS[area].label}
            </SheetDescription>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5 pt-1">
          {isPaused && <Badge variant="secondary">Paused</Badge>}
          {status === "done" && <Badge>Finished</Badge>}
          {routine && (
            <Badge variant="outline">
              {capital(
                [daysName(routine.days), routine.time]
                  .filter(Boolean)
                  .join(", ")
              )}
            </Badge>
          )}
          {routine?.until && (
            <Badge variant="outline">
              Until {dayName(routine.until, today)}
            </Badge>
          )}
          {last && (
            <Badge
              variant={
                due < today && status !== "done" ? "destructive" : "outline"
              }
            >
              Done by {dayName(due, today)}
            </Badge>
          )}
          <Badge variant="outline">
            +{xpOf(quest)} XP each {routine ? "time" : "step"}
          </Badge>
          {!isPaused && (
            <Badge variant="outline">
              {remind ? <BellIcon /> : <BellOffIcon />}
              {remind ? "Reminds you" : "No reminders"}
            </Badge>
          )}
        </div>
      </SheetHeader>
      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-4">
        {isPaused && (
          <p className="rounded-lg bg-muted px-3 py-2 text-muted-foreground">
            Paused: nothing of it is due, and it doesn&apos;t remind you.
          </p>
        )}
        {routine ? (
          <Rounds quest={quest} />
        ) : (
          <section className="space-y-3">
            {!todo && (
              <div>
                <Meter value={done} max={steps.length} label="Steps done" />
                <p className="mt-1.5 text-xs text-muted-foreground">
                  {done} of {steps.length} steps
                  {bonus > 0 &&
                    (status === "done"
                      ? ` · finished ${quest.finished ? dayName(quest.finished, today) : ""}, +${bonus} XP`
                      : ` · +${bonus} XP for finishing it`)}
                </p>
              </div>
            )}
            <StepList quest={quest} />
          </section>
        )}
        {goesOn && (
          <Button asChild variant="outline" size="sm" className="max-w-full">
            <Link href={goesOn.href}>
              <span className="truncate">{goesOn.label}</span>
              <ArrowRightIcon />
            </Link>
          </Button>
        )}
        {(status !== "done" || quest.calendar) && (
          <section className="rounded-xl border p-3">
            <InCalendar quest={quest} />
          </section>
        )}
      </div>
      <footer className="flex flex-wrap items-center gap-2 border-t p-3">
        <Button
          size="sm"
          variant="outline"
          aria-haspopup="dialog"
          onClick={() => write({ draft: draftOf(quest), quest })}
        >
          <PencilIcon />
          Change
        </Button>
        {status !== "done" && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => void store.pause(quest.id, !isPaused)}
          >
            {isPaused ? <PlayIcon /> : <PauseIcon />}
            {isPaused ? "Go on" : "Pause"}
          </Button>
        )}
        <span className="flex-1" />
        <Delete quest={quest} onClose={onClose} />
      </footer>
    </>
  )
}

/** What opens on top of a quest: its form, a cheer, a question, a message. */
const ON_TOP =
  "[data-slot^=dialog], [data-slot^=alert-dialog], [data-sonner-toaster]"

/** Everything about one quest, in a panel beside the page. */
export function QuestSheet({
  quest,
  onClose,
}: {
  quest: Quest | null
  onClose: () => void
}) {
  // The last one stays on the screen while the panel slides away.
  const [last, setLast] = useState(quest)
  if (quest && quest !== last) setLast(quest)
  const shown = quest ?? last
  return (
    <Sheet open={quest !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-lg"
        // The click that closes something on top would else close the quest as well.
        onInteractOutside={(event) => {
          const { target } = event.detail.originalEvent
          if (target instanceof Element && target.closest(ON_TOP))
            event.preventDefault()
        }}
      >
        {shown && <Details key={shown.id} quest={shown} onClose={onClose} />}
      </SheetContent>
    </Sheet>
  )
}
