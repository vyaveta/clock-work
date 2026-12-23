"use client"

import { useEffect, useRef, useState, useTransition } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { ArrowUpDownIcon, CalendarDaysIcon, FilterXIcon, PaperclipIcon, Repeat2Icon, SearchIcon, XIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { describeDays, describeTimes, firstValues, hasEmailFilters, parseEmailFilters, type EmailSort } from "@/features/executions/lib/email-filters"
import { ChoicePanel, DatePanel, FilterPill, TimesPanel, type Days, type Times } from "./email-filter-controls"
import { SourcePicker, type RunSource } from "./source-picker"

const TABS = [
    { status: undefined, label: "All" },
    { status: "sent", label: "Sent" },
    { status: "failed", label: "Not sent" },
] as const

const SORTS: { value: EmailSort; label: string; short: string; hint?: string }[] = [
    { value: "newest", label: "Newest first", short: "Newest first" },
    { value: "oldest", label: "Oldest first", short: "Oldest first" },
    { value: "most", label: "Most emailed address first", short: "Most emailed", hint: "Emails to the same address stay together" },
]

const FILES = [
    { value: "any", label: "Any email" },
    { value: "with", label: "With attachments" },
    { value: "without", label: "Without attachments" },
] as const

/** The zone the viewer's days are counted in. Only asked in the browser, when a day is picked. */
const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

/**
 * Sent / not sent tabs, search, the workflow picker, and the date, same address, attachments and order filters of the
 * sent emails page. All state lives in the URL.
 */
export function EmailFilters({ counts, sources }: { counts: { all: number; sent: number; failed: number }; sources: RunSource[] }) {
    const router = useRouter()
    const pathname = usePathname()
    const params = useSearchParams()
    const [pending, startTransition] = useTransition()
    const filters = parseEmailFilters(firstValues(params))

    // The address as this page last asked for it. A change made before the one before it has landed builds on that
    // one, so it isn't lost while the list is still loading.
    const asked = useRef(params.toString())
    useEffect(() => {
        asked.current = params.toString()
    }, [params])

    const update = (changes: Record<string, string | null>) => {
        const next = new URLSearchParams(asked.current)
        for (const [key, value] of Object.entries(changes)) {
            if (value) next.set(key, value)
            else next.delete(key)
        }
        next.delete("page") // any filter change starts from the first page
        asked.current = next.toString()
        startTransition(() => router.replace(`${pathname}${next.size ? `?${next}` : ""}`, { scroll: false }))
    }

    // Search waits for a pause in typing.
    const urlQuery = params.get("q") ?? ""
    const [query, setQuery] = useState(urlQuery)
    const [sentQuery, setSentQuery] = useState(urlQuery) // what the address was last asked to search for
    const [seenQuery, setSeenQuery] = useState(urlQuery) // what the address said when we last looked
    const typing = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
    useEffect(() => () => clearTimeout(typing.current), [])

    // When the address changes without us (the back button, a link), the box follows it, unless the user has typed
    // something that hasn't been sent yet.
    if (seenQuery !== urlQuery) {
        setSeenQuery(urlQuery)
        if (query.trim() === sentQuery) {
            setQuery(urlQuery)
            setSentQuery(urlQuery)
        }
    }

    const search = (value: string) => {
        clearTimeout(typing.current)
        setSentQuery(value.trim())
        update({ q: value.trim() || null })
    }
    const type = (value: string) => {
        setQuery(value)
        clearTimeout(typing.current)
        typing.current = setTimeout(() => search(value), 350)
    }

    const applyDays = ({ since, until }: Days) => update({ since: since ?? null, until: until ?? null, tz: since || until ? browserZone() : null })
    const applyTimes = ({ min, max }: Times) => update({ timesMin: min ? String(min) : null, timesMax: max ? String(max) : null })
    const clearFilters = () => {
        clearTimeout(typing.current)
        setQuery("")
        setSentQuery("")
        update({ status: null, source: null, q: null, since: null, until: null, tz: null, files: null, timesMin: null, timesMax: null })
    }

    const dateLabel = describeDays(filters.since, filters.until)
    const timesLabel = describeTimes(filters.timesMin, filters.timesMax)
    const filesLabel = FILES.find((option) => option.value === (filters.files ?? "any"))!.label
    const sort = SORTS.find((option) => option.value === filters.sort)!

    return (
        <div className={cn("space-y-3 transition-opacity", pending && "opacity-70")}>
            <div data-pika="free" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
                {TABS.filter((tab) => tab.status !== "failed" || counts.failed > 0 || filters.status === "failed").map((tab) => {
                    const active = tab.status === filters.status
                    const count = tab.status === "sent" ? counts.sent : tab.status === "failed" ? counts.failed : counts.all
                    return (
                        <button
                            key={tab.label}
                            type="button"
                            onClick={() => update({ status: tab.status ?? null })}
                            className={cn(
                                "inline-flex h-8 shrink-0 items-center gap-2 rounded-full border px-3.5 text-sm transition-colors",
                                active ? "border-primary/30 bg-primary/10 font-medium text-primary" : "border-transparent text-muted-foreground hover:bg-muted hover:text-foreground",
                            )}
                        >
                            {tab.label}
                            <span className={cn("rounded-full px-1.5 text-xs tabular-nums", active ? "bg-primary/15" : "bg-muted")}>{count}</span>
                        </button>
                    )
                })}
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <div className="relative flex-1">
                    <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                        value={query}
                        onChange={(event) => type(event.target.value)}
                        placeholder="Search by recipient or subject"
                        className="pl-9"
                        aria-label="Search sent emails"
                    />
                    {query && (
                        <button type="button" onClick={() => { setQuery(""); search("") }} className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground" aria-label="Clear search">
                            <XIcon className="size-3.5" />
                        </button>
                    )}
                </div>
                <SourcePicker sources={sources} value={filters.source ?? null} onChange={(id) => update({ source: id })} unit="email" />
            </div>

            <div className="flex flex-wrap items-center gap-2">
                <FilterPill icon={CalendarDaysIcon} label={dateLabel || "Date"} active={Boolean(dateLabel)} clearLabel="Clear the dates" onClear={() => applyDays({})}>
                    {(close) => <DatePanel since={filters.since} until={filters.until} onApply={applyDays} close={close} />}
                </FilterPill>
                <FilterPill icon={Repeat2Icon} label={timesLabel || "Same address"} active={Boolean(timesLabel)} clearLabel="Clear the same address filter" onClear={() => applyTimes({})}>
                    {(close) => <TimesPanel min={filters.timesMin} max={filters.timesMax} onApply={applyTimes} close={close} />}
                </FilterPill>
                <FilterPill narrow icon={PaperclipIcon} label={filters.files ? filesLabel : "Attachments"} active={Boolean(filters.files)} clearLabel="Show emails with or without attachments" onClear={() => update({ files: null })}>
                    {(close) => (
                        <ChoicePanel
                            title="Attachments"
                            options={FILES.map(({ value, label }) => ({ value, label }))}
                            value={filters.files ?? "any"}
                            onPick={(value) => update({ files: value === "any" ? null : value })}
                            close={close}
                        />
                    )}
                </FilterPill>
                <FilterPill narrow icon={ArrowUpDownIcon} label={sort.short} active={filters.sort !== "newest"} clearLabel="Show the newest first" onClear={() => update({ sort: null })}>
                    {(close) => (
                        <ChoicePanel
                            title="Order"
                            options={SORTS.map(({ value, label, hint }) => ({ value, label, hint }))}
                            value={filters.sort}
                            onPick={(value) => update({ sort: value === "newest" ? null : value })}
                            close={close}
                        />
                    )}
                </FilterPill>
                {hasEmailFilters(filters) && (
                    <Button type="button" variant="ghost" size="sm" onClick={clearFilters} className="text-muted-foreground">
                        <FilterXIcon />Clear filters
                    </Button>
                )}
            </div>
        </div>
    )
}
