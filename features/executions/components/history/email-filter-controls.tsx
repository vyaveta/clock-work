"use client"

import { useState, type ComponentType, type FormEvent, type ReactNode } from "react"
import { CheckIcon, ChevronDownIcon, XIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { cn } from "@/lib/utils"
import { DATE_PRESETS, MAX_TIMES, TIMES_PRESETS, localDay, parseCount, presetDays, validDay } from "@/features/executions/lib/email-filters"

type Icon = ComponentType<{ className?: string }>
export type Days = { since?: string; until?: string }
export type Times = { min?: number; max?: number }

/** A filter button that opens a panel. Once it filters, it is tinted and shows a cross that clears it. */
export function FilterPill({ icon: Icon, label, active, clearLabel, onClear, narrow, children }: {
    icon: Icon
    label: string
    active: boolean
    clearLabel: string
    onClear: () => void
    /** For a short list of choices: the panel doesn't need the width of a form. */
    narrow?: boolean
    children: (close: () => void) => ReactNode
}) {
    const [open, setOpen] = useState(false)
    return (
        <div className="relative max-w-full">
            <Popover open={open} onOpenChange={setOpen}>
                <PopoverTrigger asChild>
                    <button
                        type="button"
                        className={cn(
                            "flex h-9 max-w-full items-center gap-2 rounded-lg border bg-card pr-8 pl-2.5 text-left text-sm shadow-xs transition-colors outline-none",
                            "hover:bg-muted/60 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
                            active && "border-primary/30 bg-primary/5",
                        )}
                    >
                        <Icon className={cn("size-4 shrink-0", active ? "text-primary" : "text-muted-foreground")} />
                        <span className={cn("min-w-0 truncate", active ? "font-medium text-foreground" : "text-muted-foreground")}>{label}</span>
                    </button>
                </PopoverTrigger>
                {/* Never taller than the room there is: on a short screen the panel scrolls instead of running off it. */}
                <PopoverContent
                    align="start"
                    collisionPadding={12}
                    className={cn("max-h-(--radix-popover-content-available-height) gap-0 overflow-y-auto p-0", narrow ? "w-[min(17rem,calc(100vw-2rem))]" : "w-[min(22rem,calc(100vw-2rem))]")}
                >
                    {children(() => setOpen(false))}
                </PopoverContent>
            </Popover>

            {/* The cross sits outside the button so it does not open the panel. */}
            {active ? (
                <button
                    type="button"
                    onClick={onClear}
                    className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    aria-label={clearLabel}
                >
                    <XIcon className="size-3.5" />
                </button>
            ) : (
                <ChevronDownIcon className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            )}
        </div>
    )
}

function PanelHeader({ title, children }: { title: string; children?: ReactNode }) {
    return (
        <div className="space-y-0.5 px-3.5 pt-3 pb-2">
            <p className="text-sm font-medium">{title}</p>
            {children && <p className="text-xs leading-relaxed text-muted-foreground">{children}</p>}
        </div>
    )
}

function OptionRow({ active, label, hint, onClick }: { active: boolean; label: string; hint?: string; onClick: () => void }) {
    return (
        <button
            type="button"
            onClick={onClick}
            aria-pressed={active}
            className={cn("flex w-full items-center gap-2.5 rounded-md px-2 py-2 text-left text-sm transition-colors outline-none hover:bg-muted focus-visible:bg-muted", active && "bg-primary/5")}
        >
            <CheckIcon className={cn("size-4 shrink-0", active ? "text-primary" : "text-transparent")} />
            <span className="min-w-0 flex-1">
                <span className={cn("block", active && "font-medium")}>{label}</span>
                {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
            </span>
        </button>
    )
}

/** One choice out of a few: attachments, the order. */
export function ChoicePanel<T extends string>({ title, help, options, value, onPick, close }: {
    title: string
    help?: string
    options: { value: T; label: string; hint?: string }[]
    value: T
    onPick: (value: T) => void
    close: () => void
}) {
    return (
        <>
            <PanelHeader title={title}>{help}</PanelHeader>
            <div className="px-1.5 pb-1.5">
                {options.map((option) => (
                    <OptionRow key={option.value} active={option.value === value} label={option.label} hint={option.hint} onClick={() => { onPick(option.value); close() }} />
                ))}
            </div>
        </>
    )
}

/** Shortcuts for the days, and a from and to date for any other. */
export function DatePanel({ since, until, onApply, close }: Days & { onApply: (days: Days) => void; close: () => void }) {
    const [from, setFrom] = useState(since ?? "")
    const [to, setTo] = useState(until ?? "")
    const today = localDay()
    const bad = (from !== "" && !validDay(from)) || (to !== "" && !validDay(to))

    const apply = (days: Days) => {
        onApply(days)
        close()
    }
    const submit = (event: FormEvent) => {
        event.preventDefault()
        if (bad || (!from && !to)) return
        // A range typed backwards still means the days between.
        const [first, last] = from && to && from > to ? [to, from] : [from, to]
        apply({ since: first || undefined, until: last || undefined })
    }

    return (
        <>
            <PanelHeader title="Date sent">Days are counted in your own time zone, and both ends are included.</PanelHeader>
            <div className="flex flex-wrap gap-1.5 px-3.5 pb-3">
                {DATE_PRESETS.map((preset) => {
                    const days = presetDays(preset.id, today)
                    const active = days.since === since && days.until === until
                    return (
                        <button
                            key={preset.id}
                            type="button"
                            onClick={() => apply(days)}
                            aria-pressed={active}
                            className={cn(
                                "h-7 rounded-full border px-2.5 text-xs transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                                active ? "border-primary/30 bg-primary/10 font-medium text-primary" : "bg-background text-muted-foreground hover:bg-muted hover:text-foreground",
                            )}
                        >
                            {preset.label}
                        </button>
                    )
                })}
            </div>
            <form data-pika="free" onSubmit={submit} className="space-y-3 border-t px-3.5 py-3">
                <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1">
                        <span className="text-xs text-muted-foreground">From</span>
                        <Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} min="2000-01-01" max="2100-12-31" aria-invalid={from !== "" && !validDay(from)} className="dark:scheme-dark" />
                    </label>
                    <label className="space-y-1">
                        <span className="text-xs text-muted-foreground">To</span>
                        <Input type="date" value={to} onChange={(event) => setTo(event.target.value)} min="2000-01-01" max="2100-12-31" aria-invalid={to !== "" && !validDay(to)} className="dark:scheme-dark" />
                    </label>
                </div>
                {bad && <p className="text-xs text-destructive">Use a date between the years 2000 and 2100.</p>}
                <div className="flex items-center justify-between gap-2">
                    {since || until ? <Button type="button" variant="ghost" size="sm" onClick={() => apply({})}>Clear dates</Button> : <span />}
                    <Button type="submit" size="sm" disabled={bad || (!from && !to)}>Apply</Button>
                </div>
            </form>
        </>
    )
}

const MODES = [
    { value: "atLeast", label: "At least" },
    { value: "atMost", label: "At most" },
    { value: "exactly", label: "Exactly" },
    { value: "between", label: "Between" },
] as const
type Mode = (typeof MODES)[number]["value"]

/** The row of the panel that a filter already in the address belongs to. */
function modeOf({ min, max }: Times): Mode {
    if (min && max) return min === max ? "exactly" : "between"
    return max ? "atMost" : "atLeast"
}

/** What a row of the panel asks for, or undefined while its numbers are not good yet. */
function rangeOf(mode: Mode, first: string, second: string): Times | undefined {
    const a = parseCount(first)
    if (!a) return undefined
    if (mode === "atLeast") return { min: a }
    if (mode === "atMost") return { max: a }
    if (mode === "exactly") return { min: a, max: a }
    const b = parseCount(second)
    return b ? { min: Math.min(a, b), max: Math.max(a, b) } : undefined
}

const digits = (value: string) => value.replace(/\D/g, "").slice(0, String(MAX_TIMES).length)

/** How many emails went to the same address: shortcuts, and "at least", "at most", "exactly" or "between" for any other. */
export function TimesPanel({ min, max, onApply, close }: Times & { onApply: (times: Times) => void; close: () => void }) {
    const [mode, setMode] = useState<Mode>(modeOf({ min, max }))
    const [first, setFirst] = useState(String((modeOf({ min, max }) === "atMost" ? max : min) ?? ""))
    const [second, setSecond] = useState(min && max && min !== max ? String(max) : "")
    const range = rangeOf(mode, first, second)

    const apply = (times: Times) => {
        onApply(times)
        close()
    }
    const submit = (event: FormEvent) => {
        event.preventDefault()
        if (range) apply(range)
    }

    return (
        <>
            <PanelHeader title="Emails to the same address">
                Counts the emails sent to an address, from every workflow and the campaign, all time. An email that failed doesn&apos;t count.
            </PanelHeader>
            <div className="px-1.5 pb-1.5">
                <OptionRow active={!min && !max} label="Any number" onClick={() => apply({})} />
                {TIMES_PRESETS.map((preset) => (
                    <OptionRow key={preset.label} active={preset.min === min && preset.max === max} label={preset.label} hint={preset.hint} onClick={() => apply({ min: preset.min, max: preset.max })} />
                ))}
            </div>
            <form data-pika="free" onSubmit={submit} className="space-y-2 border-t px-3.5 py-3">
                <p className="text-xs text-muted-foreground">Or ask for a number of your own</p>
                <div className="flex items-center gap-2">
                    <NativeSelect value={mode} onChange={(event) => setMode(event.target.value as Mode)} aria-label="Kind of count" className="w-28 shrink-0">
                        {MODES.map((item) => <NativeSelectOption key={item.value} value={item.value}>{item.label}</NativeSelectOption>)}
                    </NativeSelect>
                    <Input inputMode="numeric" value={first} onChange={(event) => setFirst(digits(event.target.value))} placeholder="3" aria-label={mode === "between" ? "From this many" : "How many"} className="w-16 shrink-0 text-center" />
                    {mode === "between" && (
                        <>
                            <span className="text-sm text-muted-foreground">and</span>
                            <Input inputMode="numeric" value={second} onChange={(event) => setSecond(digits(event.target.value))} placeholder="5" aria-label="To this many" className="w-16 shrink-0 text-center" />
                        </>
                    )}
                </div>
                <div className="flex justify-end">
                    <Button type="submit" size="sm" disabled={!range}>Apply</Button>
                </div>
            </form>
        </>
    )
}
