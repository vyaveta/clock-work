"use client"

import { ArrowRightIcon, SunIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Meter, Panel } from "@/features/learning/components/figures"
import { useQuests } from "../hooks/use-quests"
import { addDays, capital, dayName } from "../lib/days"
import {
  agenda,
  dueOn,
  isTodo,
  nextStep,
  overdue,
  xpOf,
  type Entry,
} from "../lib/quest"
import type { Quest, Step } from "../types"
import { AreaBadge } from "./area"
import { DeviceQuestion } from "./devices"
import { EntryRow, Tick } from "./entry-row"
import { QuickAdd } from "./quick-add"
import { ReadyMade } from "./ready-made"
import { TellBox } from "./tell-box"
import { WeekChart } from "./week-chart"

const DAYS_AHEAD = 7

function Rows({ entries, showDay }: { entries: Entry[]; showDay?: boolean }) {
  return (
    <ul className="-mx-4 divide-y border-y last:-mb-4 last:border-b-0">
      {entries.map((entry) => (
        <EntryRow
          key={`${entry.quest.id} ${entry.item} ${entry.day}`}
          entry={entry}
          showDay={showDay}
        />
      ))}
    </ul>
  )
}

/** Steps whose day has gone by. */
function Late({ entries }: { entries: Entry[] }) {
  const { store, today } = useQuests()
  return (
    <Panel
      title="Still open from before"
      hint="Do it now, or give it another day. That is no shame."
      action={
        entries.length > 1 && (
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              void store.move(
                entries.map(({ quest, item, time }) => ({
                  quest: quest.id,
                  step: item,
                  due: today,
                  time,
                }))
              )
            }
          >
            Move all to today
          </Button>
        )
      }
    >
      <Rows entries={entries} />
    </Panel>
  )
}

/** The next step of quests that have nothing on a day yet. */
function Pick({ steps }: { steps: { quest: Quest; step: Step }[] }) {
  const { store, today, open } = useQuests()
  return (
    <Panel
      title="Pick something"
      hint="The next step of quests without a day. Take one for today."
    >
      <ul className="-mx-4 -mb-4 divide-y border-t">
        {steps.map(({ quest, step }) => (
          <li key={step.id} className="flex items-center gap-3 px-4 py-2.5">
            <Tick
              quest={quest}
              item={step.id}
              title={step.title}
              done={false}
            />
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => open(quest.id)}
              className="min-w-0 flex-1 rounded-md text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <span className="block text-sm font-medium break-words">
                {step.title}
              </span>
              <span className="block truncate text-xs text-muted-foreground">
                {isTodo(quest) ? "No day yet" : quest.title}
              </span>
            </button>
            <span className="hidden text-xs text-muted-foreground tabular-nums sm:block">
              +{xpOf(quest)} XP
            </span>
            <Button
              variant="outline"
              size="sm"
              aria-label={`Do ${step.title} today`}
              onClick={() =>
                void store.move([
                  { quest: quest.id, step: step.id, due: today, time: null },
                ])
              }
            >
              Today
            </Button>
          </li>
        ))}
      </ul>
    </Panel>
  )
}

/** For someone without a quest: telling Pika, one line, or something ready-made. */
function Beginning() {
  return (
    <div className="space-y-6">
      <TellBox large />
      <section className="space-y-3">
        <div>
          <h2 className="font-medium">Or add something yourself</h2>
          <p className="text-sm text-muted-foreground">
            One line is enough for a small thing.
          </p>
        </div>
        <QuickAdd />
      </section>
      <section className="space-y-3">
        <div>
          <h2 className="font-medium">Or take a ready-made quest</h2>
          <p className="text-sm text-muted-foreground">
            With its steps and days. You can change all of it first.
          </p>
        </div>
        <ReadyMade />
      </section>
    </div>
  )
}

/** What to do today, what is still open, and what comes next. */
export function TodayTab() {
  const { board, today, show } = useQuests()
  const { quests } = board
  if (!quests.length) return <Beginning />

  const due = dueOn(quests, today)
  const done = due.filter((entry) => entry.done).length
  const late = overdue(quests, today)
  const coming = agenda(
    quests,
    addDays(today, 1),
    addDays(today, DAYS_AHEAD)
  ).filter(({ done, kind }) => !done && kind !== "routine")
  const loose = quests
    .filter(({ status }) => status === "active")
    .flatMap((quest) => {
      const step = nextStep(quest)
      return step && !step.due ? [{ quest, step }] : []
    })
    .slice(0, 5)
  const byDay = Map.groupBy(coming, ({ day }) => day)

  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="min-w-0 space-y-4">
        <QuickAdd />
        {late.length > 0 && <Late entries={late} />}
        <Panel
          title="Today"
          hint={
            due.length
              ? done === due.length
                ? "All done. The rest of the day is yours."
                : `${done} of ${due.length} done`
              : "Nothing is due today."
          }
          action={
            due.length > 0 && (
              <Meter
                value={done}
                max={due.length}
                label="Done today"
                className="mt-1.5 w-28"
              />
            )
          }
        >
          {due.length ? (
            <Rows entries={due} />
          ) : (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <SunIcon aria-hidden className="size-4 shrink-0 text-chart-3" />
              {loose.length
                ? "A free day, or a good one for something from below."
                : "Enjoy it, or get ahead with something from the days to come."}
            </p>
          )}
        </Panel>
        {loose.length > 0 && <Pick steps={loose} />}
        {byDay.size > 0 && (
          <Panel
            title="Coming up"
            hint={`In the next ${DAYS_AHEAD} days`}
            action={
              <Button
                variant="ghost"
                size="xs"
                data-pika="free"
                onClick={() => show("timeline")}
              >
                Timeline
                <ArrowRightIcon />
              </Button>
            }
          >
            <div className="space-y-4">
              {[...byDay].map(([day, entries]) => (
                <section key={day}>
                  <h3 className="mb-2 text-xs font-medium text-muted-foreground">
                    {capital(dayName(day, today))}
                  </h3>
                  <Rows entries={entries} />
                </section>
              ))}
            </div>
          </Panel>
        )}
      </div>
      <div className="min-w-0 space-y-4">
        <DeviceQuestion />
        <TellBox />
        <WeekChart />
        <Recent />
      </div>
    </div>
  )
}

/** What was done last. */
function Recent() {
  const { board, today } = useQuests()
  const last = board.recent.filter(({ kind }) => kind !== "quest").slice(0, 5)
  if (!last.length) return null
  return (
    <Panel title="Done last">
      <ul className="space-y-2.5">
        {last.map(({ quest, item, title, area, xp, day }) => (
          <li key={`${quest} ${item}`} className="flex items-center gap-2.5">
            <AreaBadge area={area} className="size-7 [&_svg]:size-3.5" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm">{title}</span>
              <span className="block text-xs text-muted-foreground">
                {capital(dayName(day, today))}
              </span>
            </span>
            <span className="text-xs text-muted-foreground tabular-nums">
              +{xp} XP
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  )
}
