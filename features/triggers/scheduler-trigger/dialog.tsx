"use client"

import { useMemo, useState, type FormEvent } from "react"
import { CalendarClockIcon, CalendarIcon, ClockIcon, GlobeIcon, InfoIcon, PlusIcon, RepeatIcon, TriangleAlertIcon, XIcon } from "lucide-react"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { Note, Section, Segmented } from "@/features/executions/components/shared/fields"
import { NodeDialog } from "@/features/executions/components/shared/node-dialog"
import {
    describeSchedule, getNextSchedulerOccurrences, normalizeSchedulerConfig,
    type SchedulerConfig, type SchedulerRepeat,
} from "./schedule-utils"

const WEEK = [
    { value: 1, short: "Mon", long: "Monday" },
    { value: 2, short: "Tue", long: "Tuesday" },
    { value: 3, short: "Wed", long: "Wednesday" },
    { value: 4, short: "Thu", long: "Thursday" },
    { value: 5, short: "Fri", long: "Friday" },
    { value: 6, short: "Sat", long: "Saturday" },
    { value: 0, short: "Sun", long: "Sunday" },
]

const DAY_PRESETS = [
    { label: "Weekdays", days: [1, 2, 3, 4, 5] },
    { label: "Weekends", days: [0, 6] },
    { label: "Every day", days: [0, 1, 2, 3, 4, 5, 6] },
]

const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"

const zones = (() => {
    try {
        return Intl.supportedValuesOf("timeZone")
    } catch {
        return [] as string[]
    }
})()

const validZone = (zone: string) => {
    try {
        new Intl.DateTimeFormat("en-US", { timeZone: zone })
        return true
    } catch {
        return false
    }
}

// Old and new names of one zone, like Asia/Calcutta and Asia/Kolkata, give the same answer here.
const canonicalZone = (zone: string) => {
    try {
        return new Intl.DateTimeFormat("en-US", { timeZone: zone }).resolvedOptions().timeZone
    } catch {
        return zone
    }
}

const sameDays = (a: number[], b: number[]) => a.length === b.length && a.every((day) => b.includes(day))

interface SchedulerDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    value: SchedulerConfig
    onSave: (config: SchedulerConfig) => void
}

const SchedulerForm = ({ open, onOpenChange, value, onSave }: SchedulerDialogProps) => {
    const [startDate, setStartDate] = useState(value.startDate)
    const [repeat, setRepeat] = useState<SchedulerRepeat>(value.repeat)
    const [daysOfWeek, setDaysOfWeek] = useState<number[]>(value.daysOfWeek.length ? value.daysOfWeek : [1, 2, 3, 4, 5])
    const [times, setTimes] = useState<string[]>(value.times)
    const [timezone, setTimezone] = useState(value.timezone)
    const [tried, setTried] = useState(false)
    const myZone = browserZone()
    const inMyZone = canonicalZone(timezone) === canonicalZone(myZone)

    const toggleDay = (day: number) =>
        setDaysOfWeek((current) => current.includes(day) ? current.filter((item) => item !== day) : [...current, day])

    // What is wrong right now, in the order a person would fix it.
    const problem = !startDate ? "Choose a date."
        : repeat === "weekly" && !daysOfWeek.length ? "Pick at least one day."
            : !times.some(Boolean) ? "Add a time."
                : !validZone(timezone) ? "Choose a time zone from the list."
                    : null

    const config = useMemo(
        () => problem ? null : normalizeSchedulerConfig({ startDate, repeat, daysOfWeek: repeat === "weekly" ? daysOfWeek : [], times: times.filter(Boolean), timezone }),
        [problem, startDate, repeat, daysOfWeek, times, timezone],
    )
    // Recomputed whenever the settings change; "now" is close enough for a preview.
    const upcoming = useMemo(() => config ? getNextSchedulerOccurrences(config, new Date(), 3) : [], [config])
    const error = problem ?? (!config ? "Check the date and times." : !upcoming.length ? (repeat === "once" ? "That date and time has passed. Choose a later one." : "This schedule has no future runs.") : null)

    const format = (date: Date, zone: string) => new Intl.DateTimeFormat(undefined, {
        weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: zone,
    }).format(date)

    const save = (event: FormEvent) => {
        event.preventDefault()
        setTried(true)
        if (error || !config) return
        onSave(config)
        onOpenChange(false)
    }

    return (
        <NodeDialog
            open={open}
            onOpenChange={onOpenChange}
            icon={CalendarClockIcon}
            title="Schedule"
            description="Starts this workflow on its own at the times you choose."
            onSubmit={save}
            size="sm"
            submitLabel="Save schedule"
            footer="Save the workflow too, so the schedule takes effect."
        >
            <Section title="Repeat">
                <Segmented
                    label="Repeat"
                    className="w-full"
                    value={repeat}
                    onChange={setRepeat}
                    options={[
                        { value: "once", label: "Once", icon: CalendarIcon },
                        { value: "daily", label: "Every day", icon: RepeatIcon },
                        { value: "weekly", label: "Some days", icon: CalendarClockIcon },
                    ]}
                />
                {repeat === "weekly" && (
                    <div className="space-y-2">
                        <div className="flex gap-1.5" role="group" aria-label="Days of the week">
                            {WEEK.map((day) => {
                                const active = daysOfWeek.includes(day.value)
                                return (
                                    <button
                                        key={day.value}
                                        type="button"
                                        aria-pressed={active}
                                        aria-label={day.long}
                                        title={day.long}
                                        onClick={() => toggleDay(day.value)}
                                        className={cn(
                                            "h-9 flex-1 rounded-lg border text-sm transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                                            active ? "border-primary bg-primary font-medium text-primary-foreground" : "bg-background text-muted-foreground hover:border-foreground/20 hover:text-foreground",
                                        )}
                                    >
                                        {day.short}
                                    </button>
                                )
                            })}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                            {DAY_PRESETS.map((preset) => (
                                <button
                                    key={preset.label}
                                    type="button"
                                    onClick={() => setDaysOfWeek(preset.days)}
                                    className={cn(
                                        "rounded-full border px-2.5 py-0.5 text-xs transition-colors",
                                        sameDays(daysOfWeek, preset.days) ? "border-primary/40 bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground",
                                    )}
                                >
                                    {preset.label}
                                </button>
                            ))}
                        </div>
                    </div>
                )}
            </Section>

            <Section title="At" description={times.length > 1 ? "The workflow starts at each of these times." : undefined}>
                <div className="flex flex-wrap items-center gap-2">
                    {times.map((time, index) => (
                        <div key={index} className="flex items-center rounded-lg border bg-background pr-1 focus-within:border-ring/60">
                            <ClockIcon className="ml-2.5 size-3.5 text-muted-foreground" />
                            <Input
                                aria-label={`Time ${index + 1}`}
                                type="time"
                                value={time}
                                onChange={(event) => setTimes((current) => current.map((item, itemIndex) => itemIndex === index ? event.target.value : item))}
                                className="h-9 w-28 border-0 bg-transparent shadow-none focus-visible:ring-0 dark:bg-transparent"
                            />
                            {times.length > 1 && (
                                <button
                                    type="button"
                                    aria-label={`Remove ${time || "this time"}`}
                                    onClick={() => setTimes((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                                    className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                                >
                                    <XIcon className="size-3.5" />
                                </button>
                            )}
                        </div>
                    ))}
                    <button
                        type="button"
                        onClick={() => setTimes((current) => [...current, current.includes("09:00") ? "17:00" : "09:00"])}
                        className="inline-flex h-9 items-center gap-1 rounded-lg border border-dashed px-3 text-sm text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
                    >
                        <PlusIcon className="size-3.5" />Add a time
                    </button>
                </div>
            </Section>

            <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                    <FieldLabel htmlFor="scheduler-start-date">{repeat === "once" ? "On" : "Starting"}</FieldLabel>
                    <Input id="scheduler-start-date" type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
                </Field>
                <Field>
                    <FieldLabel htmlFor="scheduler-timezone">Time zone</FieldLabel>
                    <div className="relative">
                        <GlobeIcon className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground" />
                        <Input
                            id="scheduler-timezone"
                            list="scheduler-zones"
                            value={timezone}
                            onChange={(event) => setTimezone(event.target.value.trim())}
                            className="pl-8"
                            spellCheck={false}
                            aria-invalid={tried && !validZone(timezone)}
                        />
                        <datalist id="scheduler-zones">{zones.map((zone) => <option key={zone} value={zone} />)}</datalist>
                    </div>
                    {!inMyZone && (
                        <FieldDescription>
                            <button type="button" className="text-primary hover:underline" onClick={() => setTimezone(myZone)}>Use my time zone ({myZone})</button>
                        </FieldDescription>
                    )}
                </Field>
            </div>

            <div className={cn("rounded-xl border p-4", error ? "border-amber-500/40 bg-amber-500/5" : "bg-muted/30")}>
                {error ? (
                    <p className={cn("flex items-center gap-2 text-sm", tried ? "text-destructive" : "text-amber-800 dark:text-amber-300")}>
                        <TriangleAlertIcon className="size-4 shrink-0" />{error}
                    </p>
                ) : config && (
                    <>
                        <p className="text-sm font-medium">{describeSchedule(config)}</p>
                        <p className="text-xs text-muted-foreground">{timezone.replaceAll("_", " ")} time</p>
                        <p className="mt-3 mb-1.5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">{repeat === "once" ? "Runs" : "Next runs"}</p>
                        <ul className="space-y-1 text-sm tabular-nums">
                            {upcoming.map((date) => (
                                <li key={date.getTime()} className="flex flex-wrap items-baseline gap-x-2">
                                    <span>{format(date, timezone)}</span>
                                    {!inMyZone && <span className="text-xs text-muted-foreground">{format(date, myZone)} your time</span>}
                                </li>
                            ))}
                        </ul>
                    </>
                )}
            </div>

            {repeat !== "once" && !error && (
                <Note icon={InfoIcon}>Each run starts the whole workflow, including any emails or posts after this step.</Note>
            )}
        </NodeDialog>
    )
}

/** Each opening starts a fresh form from the saved schedule; closing keeps it for the fade-out. */
export const SchedulerDialog = (props: SchedulerDialogProps) => {
    const [opening, setOpening] = useState(0)
    const [wasOpen, setWasOpen] = useState(props.open)
    if (props.open !== wasOpen) {
        setWasOpen(props.open)
        if (props.open) setOpening((current) => current + 1)
    }
    return <SchedulerForm key={opening} {...props} />
}
