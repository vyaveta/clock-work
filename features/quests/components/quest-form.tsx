"use client"

import { useRef, useState } from "react"
import { CheckIcon, PlusIcon, Trash2Icon, WandSparklesIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { duration } from "@/features/learning/lib/dates"
import { useQuests, type Writing } from "../hooks/use-quests"
import { addDays } from "../lib/days"
import { draftShape } from "../lib/draft"
import { isTodo, spreadSteps } from "../lib/quest"
import {
  AREA_IDS,
  AREAS,
  DAY_NAMES,
  EFFORT_IDS,
  EFFORTS,
  LIMITS,
  WEEK,
  type AreaId,
  type Effort,
} from "../options"
import type { QuestDraft, StepDraft } from "../types"
import { sayAdded } from "./quick-add"

/** A step while it is written. `key` tells it apart from the others, as a new one has no id yet. */
type Row = StepDraft & { key: number; done: string | null }
type When = Pick<StepDraft, "id" | "due" | "time" | "minutes">

const NO_DAY: When = { due: null, time: null, minutes: null }
const LENGTHS = [15, 30, 45, 60, 90, 120, 180, 240]

function Length({
  id,
  value,
  onChange,
  label,
}: {
  id?: string
  value: number | null
  onChange: (minutes: number | null) => void
  label?: string
}) {
  const known =
    value && !LENGTHS.includes(value)
      ? [...LENGTHS, value].sort((a, b) => a - b)
      : LENGTHS
  return (
    <NativeSelect
      id={id}
      aria-label={label}
      className="w-full"
      value={value ?? ""}
      onChange={({ target }) => onChange(Number(target.value) || null)}
    >
      <NativeSelectOption value="">Any length</NativeSelectOption>
      {known.map((minutes) => (
        <NativeSelectOption key={minutes} value={minutes}>
          {duration(minutes)}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  )
}

/** When something is: its day, and then its time and how long it takes. */
function WhenFields({
  value,
  onChange,
  of,
}: {
  value: When
  onChange: (when: When) => void
  /** What it belongs to, for people who can't see it. Left out, the fields have labels of their own. */
  of?: string
}) {
  const { due, time, minutes } = value
  const name = (what: string) => (of ? `${what} of ${of}` : undefined)
  const field = (id: string, label: string, input: React.ReactNode) => (
    <div className="space-y-1.5">
      {!of && <Label htmlFor={id}>{label}</Label>}
      {input}
    </div>
  )
  return (
    <div className="grid gap-2 sm:grid-cols-3">
      {field(
        "quest-day",
        "Day",
        <Input
          id={of ? undefined : "quest-day"}
          aria-label={name("Day")}
          type="date"
          value={due ?? ""}
          onChange={({ target }) =>
            onChange({
              ...value,
              due: target.value || null,
              time: target.value ? time : null,
            })
          }
        />
      )}
      {field(
        "quest-time",
        "Time, if it has one",
        <Input
          id={of ? undefined : "quest-time"}
          aria-label={name("Time")}
          type="time"
          disabled={!due}
          value={time ?? ""}
          onChange={({ target }) =>
            onChange({ ...value, time: target.value || null })
          }
        />
      )}
      {field(
        "quest-length",
        "Takes",
        <Length
          id={of ? undefined : "quest-length"}
          label={name("Length")}
          value={minutes}
          onChange={(minutes) => onChange({ ...value, minutes })}
        />
      )}
    </div>
  )
}

function Steps({
  rows,
  due,
  today,
  onChange,
}: {
  rows: Row[]
  due: string | null
  today: string
  onChange: (rows: Row[]) => void
}) {
  // The highest number so far, so that a new step never gets the one of another.
  const last = useRef(rows.reduce((most, { key }) => Math.max(most, key), 0))
  const list = useRef<HTMLOListElement>(null)
  const change = (key: number, patch: Partial<Row>) =>
    onChange(rows.map((row) => (row.key === key ? { ...row, ...patch } : row)))
  const add = () => {
    onChange([
      ...rows,
      { key: ++last.current, title: "", done: null, ...NO_DAY },
    ])
    requestAnimationFrame(() =>
      list.current
        ?.querySelector<HTMLInputElement>("li:last-child input")
        ?.focus()
    )
  }
  const loose = rows.filter(({ due, done }) => !due && !done).length
  const until = due ?? addDays(today, 7 * Math.max(2, Math.ceil(loose / 2)))
  return (
    <fieldset className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <legend className="contents text-sm font-medium">Steps</legend>
        {loose > 1 && (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => onChange(spreadSteps(rows, today, until))}
          >
            <WandSparklesIcon />
            Give them all a day
          </Button>
        )}
      </div>
      <ol ref={list} className="space-y-3">
        {rows.map((row, index) => {
          const { key, title, done } = row
          const name = title || `step ${index + 1}`
          return done ? (
            <li
              key={key}
              className="flex items-center gap-2 px-1 text-sm text-muted-foreground"
            >
              <CheckIcon aria-hidden className="size-4 shrink-0 text-primary" />
              <span className="line-through">{title}</span>
              <span className="sr-only">(done)</span>
            </li>
          ) : (
            <li key={key} className="space-y-2 rounded-lg border p-2.5">
              <div className="flex gap-2">
                <Input
                  value={title}
                  maxLength={LIMITS.step}
                  aria-label={`Step ${index + 1}`}
                  placeholder="Book the eye test"
                  onChange={({ target }) =>
                    change(key, { title: target.value })
                  }
                  onKeyDown={(event) => {
                    if (event.key !== "Enter" || event.nativeEvent.isComposing)
                      return
                    // The next step, and not the whole quest.
                    event.preventDefault()
                    if (title.trim() && index === rows.length - 1) add()
                  }}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="text-muted-foreground"
                  aria-label={`Take ${name} out`}
                  title="Take out"
                  onClick={() => onChange(rows.filter((one) => one !== row))}
                >
                  <Trash2Icon />
                </Button>
              </div>
              <WhenFields
                value={row}
                of={name}
                onChange={(when) => change(key, when)}
              />
            </li>
          )
        })}
      </ol>
      {rows.length < LIMITS.steps && (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" size="sm" onClick={add}>
            <PlusIcon />
            Add a step
          </Button>
          {!rows.length && (
            <p className="text-xs text-muted-foreground">
              Something small needs none.
            </p>
          )}
        </div>
      )}
    </fieldset>
  )
}

function Form({
  draft: start,
  quest,
  from,
  onSaved,
  onClose,
}: Writing & { onClose: () => void }) {
  const { store, today, open } = useQuests()
  const [draft, setDraft] = useState(start)
  /** One thing to do has a day of its own, and no steps to write. */
  const [single, setSingle] = useState<When>(() =>
    isTodo(start)
      ? start.steps[0]
      : { ...NO_DAY, due: start.steps.length ? null : start.due }
  )
  const [rows, setRows] = useState<Row[]>(() =>
    isTodo(start)
      ? []
      : start.steps.map((step, key) => ({
          ...step,
          key,
          done: quest?.steps.find(({ id }) => id === step.id)?.done ?? null,
        }))
  )
  const [problem, setProblem] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const change = (patch: Partial<QuestDraft>) =>
    setDraft({ ...draft, ...patch })
  const { kind, routine, link } = draft
  const hasSteps = rows.length > 0

  const save = async () => {
    const title = draft.title.trim()
    const steps: StepDraft[] = hasSteps
      ? rows
          .filter(({ title }) => title.trim())
          .map(({ id, title, due, time, minutes }) => ({
            id,
            title,
            due,
            time,
            minutes,
          }))
      : [{ ...single, title }]
    const read = draftShape.safeParse({
      ...draft,
      steps: kind === "goal" && title ? steps : [],
      due: kind === "goal" ? (hasSteps ? draft.due : single.due) : null,
      routine: kind === "routine" ? routine : null,
      link:
        link?.to === "learning" && !link.subject.trim()
          ? { ...link, subject: title.slice(0, 100) }
          : link,
    })
    if (!read.success) return setProblem(read.error.issues[0].message)
    setProblem(null)
    setSaving(true)
    const saved = quest
      ? await store.update(quest.id, read.data)
      : ((await store.create([read.data], from))?.[0] ?? null)
    setSaving(false)
    if (!saved) return
    onClose()
    if (!quest) sayAdded(saved, { today, open })
    onSaved?.(saved)
  }

  return (
    <form
      noValidate
      className="contents"
      onSubmit={(event) => {
        event.preventDefault()
        if (!saving) void save()
      }}
    >
      <div className="-mx-4 min-h-0 flex-1 space-y-5 overflow-y-auto px-4 pb-1">
        {!quest && (
          <ToggleGroup
            type="single"
            variant="outline"
            aria-label="What kind of quest it is"
            value={kind}
            onValueChange={(next) =>
              next &&
              change({
                kind: next === "routine" ? "routine" : "goal",
                routine: routine ?? {
                  days: [1, 2, 3, 4, 5],
                  time: null,
                  minutes: null,
                  until: null,
                },
              })
            }
          >
            <ToggleGroupItem value="goal">Something to finish</ToggleGroupItem>
            <ToggleGroupItem value="routine">Something regular</ToggleGroupItem>
          </ToggleGroup>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="quest-title">Name</Label>
          <Input
            id="quest-title"
            value={draft.title}
            maxLength={LIMITS.title}
            placeholder={
              kind === "routine" ? "Apply for jobs" : "Get my driver's licence"
            }
            onChange={({ target }) => change({ title: target.value })}
          />
        </div>

        {kind === "routine" && routine ? (
          <>
            <div className="space-y-1.5">
              <Label id="quest-days">Days</Label>
              <ToggleGroup
                type="multiple"
                variant="outline"
                aria-labelledby="quest-days"
                className="flex-wrap"
                value={routine.days.map(String)}
                onValueChange={(days) =>
                  change({
                    routine: { ...routine, days: days.map(Number) },
                  })
                }
              >
                {WEEK.map((day) => (
                  <ToggleGroupItem
                    key={day}
                    value={String(day)}
                    aria-label={DAY_NAMES[day]}
                    className="w-11"
                  >
                    {DAY_NAMES[day].slice(0, 3)}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="quest-routine-time">Time, if it has one</Label>
                <Input
                  id="quest-routine-time"
                  type="time"
                  value={routine.time ?? ""}
                  onChange={({ target }) =>
                    change({
                      routine: { ...routine, time: target.value || null },
                    })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="quest-routine-length">Takes</Label>
                <Length
                  id="quest-routine-length"
                  value={routine.minutes}
                  onChange={(minutes) =>
                    change({ routine: { ...routine, minutes } })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="quest-routine-until">Until, if it ends</Label>
                <Input
                  id="quest-routine-until"
                  type="date"
                  value={routine.until ?? ""}
                  onChange={({ target }) =>
                    change({
                      routine: { ...routine, until: target.value || null },
                    })
                  }
                />
              </div>
            </div>
          </>
        ) : (
          <>
            {!hasSteps && <WhenFields value={single} onChange={setSingle} />}
            <Steps
              rows={rows}
              due={draft.due}
              today={today}
              onChange={(next) => {
                // Its day is the day of the first step from now on, or of the last one that is left.
                if (!hasSteps && next.length) {
                  const [first] = next
                  next = [{ ...first, ...single, title: first.title }]
                }
                setRows(next)
              }}
            />
            {hasSteps && (
              <div className="max-w-56 space-y-1.5">
                <Label htmlFor="quest-due">All done by</Label>
                <Input
                  id="quest-due"
                  type="date"
                  value={draft.due ?? ""}
                  onChange={({ target }) =>
                    change({ due: target.value || null })
                  }
                />
              </div>
            )}
          </>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="quest-area">Part of life</Label>
            <NativeSelect
              id="quest-area"
              className="w-full"
              value={draft.area}
              onChange={({ target }) =>
                change({ area: target.value as AreaId })
              }
            >
              {AREA_IDS.map((id) => (
                <NativeSelectOption key={id} value={id}>
                  {AREAS[id].label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="quest-effort">
              {kind === "routine" ? "Each time is" : "Each step is"}
            </Label>
            <NativeSelect
              id="quest-effort"
              className="w-full"
              value={draft.effort}
              onChange={({ target }) =>
                change({ effort: target.value as Effort })
              }
            >
              {EFFORT_IDS.map((id) => (
                <NativeSelectOption key={id} value={id}>
                  {EFFORTS[id].label}: {EFFORTS[id].xp} XP
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="quest-why">Why it matters to you, if you like</Label>
          <Textarea
            id="quest-why"
            value={draft.why}
            maxLength={LIMITS.why}
            placeholder="To get to work on my own"
            onChange={({ target }) => change({ why: target.value })}
          />
        </div>
        <div className="grid items-end gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="quest-link">Goes with</Label>
            <NativeSelect
              id="quest-link"
              className="w-full"
              value={link?.to ?? ""}
              onChange={({ target }) =>
                change({
                  link:
                    target.value === "jobs"
                      ? { to: "jobs" }
                      : target.value === "learning"
                        ? { to: "learning", subject: "" }
                        : null,
                })
              }
            >
              <NativeSelectOption value="">
                Nothing else here
              </NativeSelectOption>
              <NativeSelectOption value="jobs">
                My job search
              </NativeSelectOption>
              <NativeSelectOption value="learning">
                A learning plan
              </NativeSelectOption>
            </NativeSelect>
          </div>
          {link?.to === "learning" && (
            <div className="space-y-1.5">
              <Label htmlFor="quest-subject">What to learn</Label>
              <Input
                id="quest-subject"
                value={link.subject}
                maxLength={100}
                placeholder={draft.title.trim().slice(0, 100) || "Python"}
                onChange={({ target }) =>
                  change({
                    link: { to: "learning", subject: target.value },
                  })
                }
              />
            </div>
          )}
        </div>
        <div className="flex items-start justify-between gap-4">
          <div>
            <Label htmlFor="quest-remind">Remind me</Label>
            <p className="mt-0.5 text-xs text-muted-foreground">
              When something of it is due, at the times you chose in Settings.
            </p>
          </div>
          <Switch
            id="quest-remind"
            checked={draft.remind}
            onCheckedChange={(remind) => change({ remind })}
          />
        </div>
      </div>
      <DialogFooter className="sm:items-center">
        {problem && (
          // On a phone they are below each other, and this comes first.
          <p
            role="alert"
            className="order-last flex-1 text-sm text-destructive sm:order-none"
          >
            {problem}
          </p>
        )}
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving}>
          {saving && <Spinner />}
          {quest ? "Save" : "Add quest"}
        </Button>
      </DialogFooter>
    </form>
  )
}

/** Writing a quest or changing one. What Pika or a ready-made quest suggests is looked over here as well. */
export function QuestForm({
  writing,
  onClose,
}: {
  writing: Writing | null
  onClose: () => void
}) {
  // The last one stays on the screen while the window closes.
  const [{ shown, times }, setShown] = useState({ shown: writing, times: 0 })
  if (writing && writing !== shown)
    setShown({ shown: writing, times: times + 1 })
  return (
    <Dialog open={writing !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="flex max-h-[min(90dvh,52rem)] flex-col sm:max-w-xl"
        // A press beside it would throw away what was written.
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>
            {shown?.quest ? "Change quest" : "New quest"}
          </DialogTitle>
          <DialogDescription>
            {shown?.quest
              ? "What you ticked off already stays."
              : shown?.draft.title
                ? "Change whatever doesn't fit before you add it."
                : "Something to get done, or something to keep up."}
          </DialogDescription>
        </DialogHeader>
        {shown && <Form key={times} {...shown} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  )
}
