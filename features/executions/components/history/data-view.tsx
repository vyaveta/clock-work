"use client"

import { useState } from "react"
import { cn } from "@/lib/utils"

const LONG_TEXT = 140
const LIST_PREVIEW = 5

function TextValue({ value }: { value: string }) {
    const [open, setOpen] = useState(false)
    if (value === "") return <span className="text-muted-foreground italic">empty</span>
    if (value.length <= LONG_TEXT && !value.includes("\n")) return <span className="[overflow-wrap:anywhere]">{value}</span>
    const long = value.length > 1200
    return (
        <div>
            <p className={cn("whitespace-pre-wrap [overflow-wrap:anywhere] rounded-md bg-muted/50 px-3 py-2 leading-relaxed", long && !open && "max-h-48 overflow-hidden [mask-image:linear-gradient(to_bottom,black_70%,transparent)]")}>
                {value}
            </p>
            {long && (
                <button type="button" onClick={() => setOpen(!open)} className="mt-1 text-xs font-medium text-primary hover:underline">
                    {open ? "Show less" : `Show all ${value.length.toLocaleString()} characters`}
                </button>
            )}
        </div>
    )
}

function ListValue({ items, depth }: { items: unknown[]; depth: number }) {
    const [open, setOpen] = useState(false)
    if (!items.length) return <span className="text-muted-foreground italic">empty list</span>
    // Short lists of plain values read best as chips.
    if (items.length <= 12 && items.every((item) => ["string", "number", "boolean"].includes(typeof item) && String(item).length < 40)) {
        return (
            <div className="flex flex-wrap gap-1">
                {items.map((item, index) => <span key={index} className="rounded-md border bg-background px-1.5 py-0.5 text-xs">{String(item)}</span>)}
            </div>
        )
    }
    const shown = open ? items : items.slice(0, LIST_PREVIEW)
    return (
        <div className="space-y-2">
            <p className="text-xs text-muted-foreground">{items.length} item{items.length === 1 ? "" : "s"}</p>
            <ol className="space-y-2">
                {shown.map((item, index) => (
                    <li key={index} className="flex gap-2">
                        <span className="w-5 shrink-0 pt-0.5 text-right font-mono text-[11px] text-muted-foreground">{index + 1}</span>
                        <div className="min-w-0 flex-1"><Value value={item} depth={depth + 1} /></div>
                    </li>
                ))}
            </ol>
            {items.length > LIST_PREVIEW && (
                <button type="button" onClick={() => setOpen(!open)} className="ml-7 text-xs font-medium text-primary hover:underline">
                    {open ? "Show fewer" : `Show ${items.length - LIST_PREVIEW} more`}
                </button>
            )}
        </div>
    )
}

function ObjectValue({ value, depth }: { value: Record<string, unknown>; depth: number }) {
    const entries = Object.entries(value)
    if (!entries.length) return <span className="text-muted-foreground italic">empty</span>
    return (
        <dl className={cn("grid gap-x-3 gap-y-2 sm:grid-cols-[minmax(0,max-content)_minmax(0,1fr)]", depth > 0 && "rounded-lg border bg-background/60 p-2.5")}>
            {entries.map(([key, item]) => (
                <div key={key} className="contents">
                    <dt className="max-w-32 truncate pt-0.5 font-mono text-xs text-muted-foreground" title={key}>{key}</dt>
                    <dd className="min-w-0"><Value value={item} depth={depth + 1} /></dd>
                </div>
            ))}
        </dl>
    )
}

function Value({ value, depth }: { value: unknown; depth: number }) {
    if (value === null || value === undefined) return <span className="text-muted-foreground">—</span>
    if (typeof value === "string") return <TextValue value={value} />
    if (typeof value === "number") return <span className="font-mono tabular-nums text-teal-700 dark:text-teal-300">{value}</span>
    if (typeof value === "boolean") return <span className={cn("font-mono", value ? "text-primary" : "text-muted-foreground")}>{String(value)}</span>
    if (Array.isArray(value)) return <ListValue items={value} depth={depth} />
    if (typeof value === "object") return <ObjectValue value={value as Record<string, unknown>} depth={depth} />
    return <span>{String(value)}</span>
}

/** Readable view of stored step data: nested fields, long text and lists without raw JSON. */
export function DataView({ value }: { value: unknown }) {
    const stored = value as { truncated?: boolean; preview?: string } | null
    if (stored && typeof stored === "object" && stored.truncated && typeof stored.preview === "string") {
        return (
            <div className="space-y-2">
                <p className="text-xs text-muted-foreground">This data was too large to keep in full; the first part is shown.</p>
                <pre className="max-h-96 overflow-auto rounded-md bg-muted/50 p-3 font-mono text-xs whitespace-pre-wrap break-all">{stored.preview}</pre>
            </div>
        )
    }
    return <div className="text-sm"><Value value={value} depth={0} /></div>
}
