"use client"

import { useState } from "react"
import {
  CalendarCheckIcon,
  CalendarPlusIcon,
  DownloadIcon,
  FlagIcon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { Panel } from "@/features/learning/components/figures"
import { cn } from "@/lib/utils"
import { useQuests } from "../hooks/use-quests"
import { calendarEntries, questCalendar } from "../lib/calendar"
import {
  addDays,
  capital,
  dayName,
  daysBetween,
  daysName,
  shortDay,
} from "../lib/days"
import { agenda } from "../lib/quest"
import {
  placeOf,
  timelineOf,
  type Mark,
  type Row,
  type Timeline,
} from "../lib/timeline"
import { EntryRow } from "./entry-row"

const percent = (share: number) => `${share * 100}%`

const STATE_NAME: Record<Mark["state"], string> = {
  done: "done",
  open: "to do",
  late: "late",
}

/** Every state has a shape of its own, so that nobody has to tell colours apart. */
function Dot({ state, isEnd }: Pick<Mark, "state" | "isEnd">) {
  if (isEnd)
    return (
      <FlagIcon
        aria-hidden
        className={cn(
          "size-4 fill-card stroke-[2.5]",
          state === "late" ? "text-destructive" : "text-primary"
        )}
      />
    )
  return (
    <span
      aria-hidden
      className={cn(
        "block size-2.5 ring-2 ring-card",
        state === "late" ? "rotate-45 rounded-[2px]" : "rounded-full",
        state === "done" && "bg-primary",
        state === "open" && "border-2 border-primary bg-card",
        state === "late" && "bg-destructive"
      )}
    />
  )
}

function Bar({ row, line }: { row: Row; line: Timeline }) {
  const { open, today } = useQuests()
  const { quest, first, last, days } = row
  const total = daysBetween(line.from, line.until) + 1
  const { routine } = quest
  return (
    <>
      <span
        aria-hidden
        className={cn(
          "absolute top-1/2 -translate-y-1/2 rounded-full",
          routine ? "h-1 bg-primary/35" : "h-2 bg-primary/15"
        )}
        style={{
          left: percent(daysBetween(line.from, first) / total),
          width: percent((daysBetween(first, last) + 1) / total),
        }}
      />
      {days.map(({ day, marks }) => {
        // Of several things on one day, the one that needs doing most is shown.
        const state = (["late", "open", "done"] as const).find((one) =>
          marks.some((mark) => mark.state === one)
        )!
        const says = marks.map(
          ({ title, time, state }) =>
            `${[title, time].filter(Boolean).join(", ")} (${STATE_NAME[state]})`
        )
        return (
          <Tooltip key={day}>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-haspopup="dialog"
                aria-label={`${capital(dayName(day, today))}: ${says.join("; ")}`}
                onClick={() => open(quest.id)}
                className="absolute top-1/2 flex size-6 -translate-1/2 items-center justify-center rounded-full outline-none hover:bg-primary/10 focus-visible:ring-3 focus-visible:ring-ring/50"
                style={{ left: percent(placeOf(day, line)) }}
              >
                <Dot state={state} isEnd={marks.some(({ isEnd }) => isEnd)} />
              </button>
            </TooltipTrigger>
            <TooltipContent className="flex-col items-start gap-0.5">
              <span className="font-medium">
                {capital(dayName(day, today))}
              </span>
              {says.map((one, index) => (
                <span key={index}>{one}</span>
              ))}
            </TooltipContent>
          </Tooltip>
        )
      })}
    </>
  )
}

function Chart({ line }: { line: Timeline }) {
  const { today, open } = useQuests()
  const days = daysBetween(line.from, line.until) + 1
  const weeks = days / 7
  // As many dates as fit beside each other: six on a wide screen, and half of them on a phone.
  const every = Math.ceil(weeks / 6)
  const dates = Array.from({ length: Math.ceil(weeks / every) }, (_, index) =>
    addDays(line.from, index * every * 7)
  )
  const now = percent(placeOf(today, line))
  return (
    <div className="relative">
      <div className="relative ml-0 h-10 text-[11px] text-muted-foreground sm:ml-48">
        {dates.map((day, index) => (
          <span
            key={day}
            className={cn(
              "absolute top-5 pl-1",
              index % 2 === 1 && "hidden sm:inline"
            )}
            style={{ left: percent(daysBetween(line.from, day) / days) }}
          >
            {shortDay(day)}
          </span>
        ))}
        <span
          className="absolute top-0 -translate-x-1/2 rounded bg-card px-1 font-medium text-foreground"
          style={{ left: now }}
        >
          Today
        </span>
      </div>
      <div
        aria-hidden
        className="pointer-events-none absolute top-5 right-0 bottom-0 left-0 sm:left-48"
      >
        {dates.map((day, index) => (
          <span
            key={day}
            className={cn(
              "absolute inset-y-0 w-px bg-border",
              index % 2 === 1 && "hidden sm:block"
            )}
            style={{ left: percent(daysBetween(line.from, day) / days) }}
          />
        ))}
        <span
          className="absolute inset-y-0 border-l-[1.5px] border-dashed border-muted-foreground"
          style={{ left: now }}
        />
      </div>
      <ul className="relative">
        {line.rows.map((row) => {
          const { quest } = row
          const { title, routine } = quest
          return (
            <li
              key={quest.id}
              className="border-t py-1.5 sm:flex sm:items-center"
            >
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={() => open(quest.id)}
                className="block w-full min-w-0 shrink-0 rounded text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:w-48 sm:pr-4"
              >
                <span className="block truncate text-sm font-medium">
                  <span className="bg-card">{title}</span>
                </span>
                {routine && (
                  <span className="block truncate text-xs text-muted-foreground">
                    <span className="bg-card">
                      {capital(daysName(routine.days))}
                    </span>
                  </span>
                )}
              </button>
              <div className="relative h-7 min-w-0 flex-1">
                <Bar row={row} line={line} />
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function Legend({ line }: { line: Timeline }) {
  const marks = line.rows.flatMap(({ days }) =>
    days.flatMap(({ marks }) => marks)
  )
  const has = (test: (mark: Mark) => boolean) => marks.some(test)
  const items = [
    has(({ state, isEnd }) => state === "open" && !isEnd) && {
      name: "To do",
      state: "open" as const,
      isEnd: false,
    },
    has(({ state }) => state === "done") && {
      name: "Done",
      state: "done" as const,
      isEnd: false,
    },
    has(({ state, isEnd }) => state === "late" && !isEnd) && {
      name: "Late",
      state: "late" as const,
      isEnd: false,
    },
    has(({ isEnd }) => isEnd) && {
      name: "Last day",
      state: "open" as const,
      isEnd: true,
    },
  ].filter((item) => item !== false)
  return (
    <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 border-t pt-3 text-xs text-muted-foreground">
      {items.map(({ name, state, isEnd }) => (
        <li key={name} className="flex items-center gap-2">
          <Dot state={state} isEnd={isEnd} />
          {name}
        </li>
      ))}
      {line.rows.some(({ quest }) => quest.routine) && (
        <li className="flex items-center gap-2">
          <span
            aria-hidden
            className="block h-1 w-5 rounded-full bg-primary/35"
          />
          Regular
        </li>
      )}
    </ul>
  )
}

function download(text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/calendar" }))
  const link = document.createElement("a")
  link.href = url
  link.download = "life-quests.ics"
  link.click()
  URL.revokeObjectURL(url)
}

function ToCalendar() {
  const { board, calendar } = useQuests()
  const dated = board.quests.filter(
    (quest) => quest.status === "active" && calendarEntries(quest).length > 0
  )
  const inside = dated.filter((quest) => quest.calendar)
  const missing = dated.filter((quest) => !quest.calendar)
  // In there, but not as they are now.
  const behind = board.quests.filter((quest) => quest.calendar?.problem)
  const { busy } = calendar
  if (!dated.length && !behind.length) return null
  return (
    <section className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border bg-card px-4 py-3">
      <CalendarCheckIcon aria-hidden className="size-5 shrink-0 text-primary" />
      <p className="min-w-0 flex-1 basis-64 text-sm" role="status">
        {busy && busy.of > 1
          ? `Adding ${busy.done + 1} of ${busy.of}…`
          : missing.length
            ? inside.length
              ? `${inside.length} of ${dated.length} quests are in your Google Calendar.`
              : "Put your quests into your Google Calendar, beside everything else you have planned."
            : behind.length
              ? `Your Google Calendar missed a change in ${behind.length === 1 ? `“${behind[0].title}”` : `${behind.length} quests`}.`
              : "All of it is in your Google Calendar, and follows when you change something here."}
      </p>
      <div className="flex flex-wrap gap-2">
        {missing.length + behind.length > 0 && (
          <Button
            size="sm"
            disabled={busy !== null}
            onClick={() => calendar.add([...missing, ...behind])}
          >
            {busy ? <Spinner /> : <CalendarPlusIcon />}
            {!missing.length
              ? "Try again"
              : inside.length
                ? "Add the rest"
                : "Add to Google Calendar"}
          </Button>
        )}
        <Button
          size="sm"
          variant="outline"
          data-pika="free"
          title="A file for Apple Calendar, Outlook and others"
          onClick={() => download(questCalendar(dated, window.location.origin))}
        >
          <DownloadIcon />
          Calendar file
        </Button>
      </div>
    </section>
  )
}

/** The most days that are listed before someone asks for more. */
const LISTED = 14

/** Everything with a day, on a line and as a list. */
export function TimelineTab() {
  const { board, today, show } = useQuests()
  const [all, setAll] = useState(false)
  const line = timelineOf(board.quests, today)
  if (!line.rows.length)
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-4 py-12 text-center">
        <p className="font-medium">Nothing has a day yet</p>
        <p className="max-w-md text-sm text-muted-foreground">
          As soon as a quest or one of its steps has a day, you see it here on a
          line, and can put it into your Google Calendar.
        </p>
        <Button size="sm" onClick={() => show("quests")}>
          Go to your quests
        </Button>
      </div>
    )
  const ahead = agenda(board.quests, today, line.until).filter(
    ({ kind, quest }) => kind !== "routine" && quest.status !== "done"
  )
  const days = [...Map.groupBy(ahead, ({ day }) => day)]
  return (
    <div className="space-y-4">
      <ToCalendar />
      <Panel
        title="What is going on"
        hint={`${shortDay(line.from)} to ${shortDay(line.until)}`}
      >
        <Chart line={line} />
        <Legend line={line} />
      </Panel>
      {days.length > 0 && (
        <Panel title="Day by day">
          <div className="space-y-4">
            {days.slice(0, all ? undefined : LISTED).map(([day, entries]) => (
              <section key={day}>
                <h3 className="mb-2 text-xs font-medium text-muted-foreground">
                  {capital(dayName(day, today))}
                </h3>
                <ul className="-mx-4 divide-y border-y">
                  {entries.map((entry) => (
                    <EntryRow
                      key={`${entry.quest.id} ${entry.item}`}
                      entry={entry}
                    />
                  ))}
                </ul>
              </section>
            ))}
            {days.length > LISTED && !all && (
              <Button
                variant="outline"
                size="sm"
                data-pika="free"
                onClick={() => setAll(true)}
              >
                Show all {days.length} days
              </Button>
            )}
          </div>
        </Panel>
      )}
    </div>
  )
}
