import { CalendarIcon, RepeatIcon, TargetIcon } from "lucide-react"
import { capital, dayName } from "../lib/days"
import { whenOf } from "../lib/quick-add"
import { EFFORTS } from "../options"
import type { QuestDraft, StepDraft } from "../types"
import { AreaBadge } from "./area"

const SHOWN = 6

const dayOf = ({ due, time }: StepDraft, today: string) =>
  due ? [capital(dayName(due, today)), time].filter(Boolean).join(", ") : ""

/** A quest that isn't there yet, to look over. */
export function DraftCard({
  draft,
  today,
  children,
}: {
  draft: QuestDraft
  today: string
  /** What can be done with it. */
  children?: React.ReactNode
}) {
  const { title, why, area, effort, kind, steps, due } = draft
  const isRoutine = kind === "routine"
  const Icon = isRoutine ? RepeatIcon : steps.length ? TargetIcon : CalendarIcon
  const day = isRoutine
    ? capital(whenOf(draft, today))
    : due
      ? `Done by ${dayName(due, today)}`
      : steps.length
        ? ""
        : "No day yet"
  const left = steps.length - SHOWN
  return (
    <article className="flex h-full flex-col gap-3 rounded-xl border bg-card p-4">
      <header className="flex items-start gap-3">
        <AreaBadge area={area} />
        <div className="min-w-0">
          <h3 className="text-sm font-medium break-words">{title}</h3>
          {why && (
            <p className="mt-0.5 text-xs break-words text-muted-foreground">
              {why}
            </p>
          )}
        </div>
      </header>
      {steps.length > 0 && (
        <ol className="space-y-1.5 text-sm">
          {steps.slice(0, SHOWN).map((step, index) => (
            <li key={index} className="flex items-baseline gap-2">
              <span
                aria-hidden
                className="size-1.5 shrink-0 -translate-y-0.5 rounded-full bg-primary/50"
              />
              <span className="min-w-0 flex-1 break-words">{step.title}</span>
              <span className="shrink-0 text-xs text-muted-foreground">
                {dayOf(step, today)}
              </span>
            </li>
          ))}
          {left > 0 && (
            <li className="pl-3.5 text-xs text-muted-foreground">
              and {left} more
            </li>
          )}
        </ol>
      )}
      <p className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        {day && (
          <span className="flex items-center gap-1.5">
            <Icon aria-hidden className="size-3.5" />
            {day}
          </span>
        )}
        <span>
          {EFFORTS[effort].xp} XP each {isRoutine ? "time" : "step"}
        </span>
      </p>
      {children}
    </article>
  )
}
