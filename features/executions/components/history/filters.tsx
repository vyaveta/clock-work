"use client"

import { useEffect, useState, useTransition } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { MailIcon, SearchIcon, XIcon } from "lucide-react"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import type { RunStatus } from "./meta"
import { SourcePicker, type RunSource } from "./source-picker"

const TABS: { status?: RunStatus; label: string }[] = [
    { label: "All" },
    { status: "RUNNING", label: "Running" },
    { status: "SUCCESS", label: "Succeeded" },
    { status: "FAILED", label: "Failed" },
    { status: "CANCELLED", label: "Cancelled" },
]

/** Status tabs, source picker, search and the emails-only toggle. All state lives in the URL. */
export function ExecutionFilters({ counts, sources }: { counts: Record<RunStatus, number>; sources: RunSource[] }) {
    const router = useRouter()
    const pathname = usePathname()
    const params = useSearchParams()
    const [pending, startTransition] = useTransition()
    const [query, setQuery] = useState(params.get("q") ?? "")

    const update = (changes: Record<string, string | null>) => {
        const next = new URLSearchParams(params.toString())
        for (const [key, value] of Object.entries(changes)) {
            if (value) next.set(key, value)
            else next.delete(key)
        }
        next.delete("page") // any filter change starts from the first page
        startTransition(() => router.replace(`${pathname}${next.size ? `?${next}` : ""}`, { scroll: false }))
    }

    // Search waits for a pause in typing.
    useEffect(() => {
        if (query === (params.get("q") ?? "")) return
        const timer = setTimeout(() => update({ q: query.trim() || null }), 350)
        return () => clearTimeout(timer)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [query])

    const status = params.get("status")?.toUpperCase()
    const total = Object.values(counts).reduce((sum, count) => sum + count, 0)
    const emailsOnly = params.get("emails") === "1"

    return (
        <div className={cn("space-y-3 transition-opacity", pending && "opacity-70")}>
            <div data-pika="free" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
                {TABS.filter((tab) => !tab.status || tab.status === status || counts[tab.status] > 0).map((tab) => {
                    const active = (tab.status ?? undefined) === (status || undefined)
                    const count = tab.status ? counts[tab.status] : total
                    return (
                        <button
                            key={tab.label}
                            type="button"
                            onClick={() => update({ status: tab.status?.toLowerCase() ?? null })}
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
                        onChange={(event) => setQuery(event.target.value)}
                        placeholder="Search by workflow, job, error, or email recipient"
                        className="pl-9"
                        aria-label="Search executions"
                    />
                    {query && (
                        <button type="button" onClick={() => setQuery("")} className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground" aria-label="Clear search">
                            <XIcon className="size-3.5" />
                        </button>
                    )}
                </div>
                <SourcePicker sources={sources} value={params.get("source")} onChange={(id) => update({ source: id })} />
                <button
                    type="button"
                    onClick={() => update({ emails: emailsOnly ? null : "1" })}
                    aria-pressed={emailsOnly}
                    data-pika="free"
                    className={cn(
                        "inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-lg border px-3 text-sm transition-colors",
                        emailsOnly ? "border-primary/30 bg-primary/10 text-primary" : "bg-card text-muted-foreground hover:text-foreground",
                    )}
                >
                    <MailIcon className="size-4" />
                    Sent emails
                </button>
            </div>
        </div>
    )
}
