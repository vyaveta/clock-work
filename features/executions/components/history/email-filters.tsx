"use client"

import { useEffect, useState, useTransition } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { SearchIcon, XIcon } from "lucide-react"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { SourcePicker, type RunSource } from "./source-picker"

const TABS = [
    { status: undefined, label: "All" },
    { status: "sent", label: "Sent" },
    { status: "failed", label: "Not sent" },
] as const

/** Sent / not sent tabs, search and the workflow picker for the sent emails page. All state lives in the URL. */
export function EmailFilters({ counts, sources }: { counts: { sent: number; failed: number }; sources: RunSource[] }) {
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

    const status = params.get("status")

    return (
        <div className={cn("space-y-3 transition-opacity", pending && "opacity-70")}>
            <div className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
                {TABS.filter((tab) => tab.status !== "failed" || counts.failed > 0 || status === "failed").map((tab) => {
                    const active = (tab.status ?? null) === (status ?? null)
                    const count = tab.status === "sent" ? counts.sent : tab.status === "failed" ? counts.failed : counts.sent + counts.failed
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
                        onChange={(event) => setQuery(event.target.value)}
                        placeholder="Search by recipient or subject"
                        className="pl-9"
                        aria-label="Search sent emails"
                    />
                    {query && (
                        <button type="button" onClick={() => setQuery("")} className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground" aria-label="Clear search">
                            <XIcon className="size-3.5" />
                        </button>
                    )}
                </div>
                <SourcePicker sources={sources} value={params.get("source")} onChange={(id) => update({ source: id })} unit="email" />
            </div>
        </div>
    )
}
