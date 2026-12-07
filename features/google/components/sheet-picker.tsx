"use client"

import { useEffect, useEffectEvent, useRef, useState } from "react"
import Image from "next/image"
import { AlertTriangleIcon, ArrowUpRightIcon, Loader2Icon, RefreshCwIcon, TableIcon } from "lucide-react"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { getSpreadsheetInfo, type SpreadsheetInfo } from "../actions"

export type SheetLocation = { spreadsheet: string; sheetName: string }

/** The spreadsheet id in a Google Sheets link, or a bare id. */
export const spreadsheetId = (input: string) => {
    const trimmed = input.trim()
    return trimmed.match(/\/spreadsheets\/d\/([A-Za-z0-9_-]+)/)?.[1] ?? (/^[A-Za-z0-9_-]{25,}$/.test(trimmed) ? trimmed : null)
}

type Loaded = SpreadsheetInfo & { key: string }

/**
 * Spreadsheet link and tab. Once the link is pasted it shows the spreadsheet's name,
 * its tabs to pick from, and the column names in row 1 of the chosen tab.
 */
export function SheetPicker({ id, value, onChange, onColumns, allowNewTab, pickLoneTab, missingTabNote, error, reloadKey = 0 }: {
    id: string
    value: SheetLocation
    onChange: (value: SheetLocation) => void
    /** Row 1 of the chosen tab, whenever it loads. */
    onColumns?: (columns: string[]) => void
    /** The node creates the tab if it is missing. */
    allowNewTab?: boolean
    /** Any tab will do: when a newly pasted spreadsheet has one tab and the named tab is missing, choose that tab. */
    pickLoneTab?: boolean
    /** Shown when the named tab is not in the spreadsheet. */
    missingTabNote?: string
    error?: string
    /** Change to load again, e.g. after Google is connected. */
    reloadKey?: number
}) {
    const sheetId = spreadsheetId(value.spreadsheet)
    const tabName = value.sheetName.trim()
    const key = `${sheetId}|${tabName.toLowerCase()}|${reloadKey}`
    const [loaded, setLoaded] = useState<Loaded | null>(null)
    const [loadingKey, setLoadingKey] = useState<string | null>(null)
    const [refresh, setRefresh] = useState(0)
    const reportColumns = useEffectEvent((columns: string[]) => onColumns?.(columns))
    // The spreadsheet whose first load has been seen, so a lone tab is picked only right after pasting.
    const seenSheet = useRef<string | null>(null)
    const pickTab = useEffectEvent((info: SpreadsheetInfo) => {
        const firstLoad = seenSheet.current !== sheetId
        seenSheet.current = sheetId
        if (info.tabFound) return
        // The pasted link points at a tab.
        if (info.linkedTab) return onChange({ ...value, sheetName: info.linkedTab })
        // A spreadsheet with one tab, and the name typed is not it: that tab is the one meant.
        if (firstLoad && pickLoneTab && info.tabs.length === 1) onChange({ ...value, sheetName: info.tabs[0] })
    })

    useEffect(() => {
        if (!sheetId) return
        let live = true
        const requestKey = `${key}|${refresh}`
        // Wait for typing to stop before asking Google.
        const timer = window.setTimeout(() => {
            setLoadingKey(requestKey)
            getSpreadsheetInfo(value.spreadsheet, tabName)
                .catch((): SpreadsheetInfo => ({ tabs: [], columns: [], tabFound: false, error: "Could not reach Google. Try again." }))
                .then((info) => {
                    if (!live) return
                    setLoaded({ ...info, key })
                    setLoadingKey(null)
                    if (!info.error) {
                        reportColumns(info.columns)
                        pickTab(info)
                    }
                })
        }, 450)
        return () => {
            live = false
            window.clearTimeout(timer)
        }
        // value.spreadsheet is part of `key` through sheetId; the gid only matters on first load.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key, refresh])

    const info = loaded?.key === key ? loaded : null
    const loading = !!sheetId && (loadingKey !== null || !info)
    const invalidLink = value.spreadsheet.trim() !== "" && !sheetId

    return (
        <div className="space-y-3">
            <Field data-invalid={!!error || invalidLink}>
                <FieldLabel htmlFor={`${id}-spreadsheet`}>Spreadsheet</FieldLabel>
                <div className="relative">
                    <Image src="/logos/googlesheets.webp" alt="" width={16} height={16} className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 object-contain" />
                    <Input
                        id={`${id}-spreadsheet`}
                        value={value.spreadsheet}
                        onChange={(event) => onChange({ ...value, spreadsheet: event.target.value })}
                        placeholder="Paste the link from your browser, https://docs.google.com/spreadsheets/d/…"
                        aria-invalid={!!error || invalidLink}
                        spellCheck={false}
                        className="pl-9"
                    />
                </div>
                {invalidLink && <FieldError>That is not a Google Sheets link. Copy it from the address bar while the sheet is open.</FieldError>}
                {error && !invalidLink && <FieldError>{error}</FieldError>}
            </Field>

            {sheetId && (
                <div className="space-y-3 rounded-xl border bg-muted/25 p-3">
                    <div className="flex items-center gap-2 text-sm">
                        <TableIcon className="size-4 shrink-0 text-muted-foreground" />
                        <span className="min-w-0 flex-1 truncate font-medium">
                            {info?.title ?? (info?.error ? "Spreadsheet" : "Opening the spreadsheet…")}
                        </span>
                        {loading
                            ? <Loader2Icon className="size-3.5 shrink-0 animate-spin text-muted-foreground" />
                            : (
                                <button type="button" onClick={() => setRefresh((current) => current + 1)} className="rounded p-1 text-muted-foreground hover:bg-background hover:text-foreground" title="Load again, e.g. after changing row 1" aria-label="Load the spreadsheet again">
                                    <RefreshCwIcon className="size-3.5" />
                                </button>
                            )}
                        <a
                            href={`https://docs.google.com/spreadsheets/d/${sheetId}/edit`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex shrink-0 items-center gap-0.5 text-xs font-medium text-primary hover:underline"
                        >
                            Open<ArrowUpRightIcon className="size-3" />
                        </a>
                    </div>

                    {info?.error && (
                        <p className="flex gap-1.5 text-xs text-destructive"><AlertTriangleIcon className="mt-px size-3.5 shrink-0" />{info.error}</p>
                    )}

                    <Field>
                        <div className="flex items-baseline justify-between gap-2">
                            <FieldLabel htmlFor={`${id}-tab`}>Tab</FieldLabel>
                            <span className="text-xs text-muted-foreground">The name at the bottom of the sheet</span>
                        </div>
                        <Input
                            id={`${id}-tab`}
                            list={`${id}-tabs`}
                            value={value.sheetName}
                            onChange={(event) => onChange({ ...value, sheetName: event.target.value })}
                            placeholder="Sheet1"
                            className="bg-background"
                        />
                        <datalist id={`${id}-tabs`}>{info?.tabs.map((tab) => <option key={tab} value={tab} />)}</datalist>
                        {!!info?.tabs.length && (
                            <div className="flex flex-wrap gap-1.5">
                                {info.tabs.map((tab) => {
                                    const active = tab.toLowerCase() === tabName.toLowerCase()
                                    return (
                                        <button
                                            key={tab}
                                            type="button"
                                            onClick={() => onChange({ ...value, sheetName: tab })}
                                            aria-pressed={active}
                                            className={cn(
                                                "rounded-md border px-2 py-0.5 text-xs transition-colors",
                                                active ? "border-primary/50 bg-primary/10 font-medium text-primary" : "bg-background text-muted-foreground hover:text-foreground",
                                            )}
                                        >
                                            {tab}
                                        </button>
                                    )
                                })}
                            </div>
                        )}
                    </Field>

                    {info && !info.error && (
                        info.tabFound ? (
                            info.columns.length ? (
                                <div className="space-y-1.5">
                                    <p className="text-xs text-muted-foreground">Columns in row 1</p>
                                    <div className="flex flex-wrap gap-1">
                                        {info.columns.map((column) => (
                                            <span key={column} className="rounded bg-background px-1.5 py-0.5 text-xs ring-1 ring-border">{column}</span>
                                        ))}
                                    </div>
                                </div>
                            ) : (
                                <p className="flex gap-1.5 text-xs text-amber-700 dark:text-amber-400">
                                    <AlertTriangleIcon className="mt-px size-3.5 shrink-0" />Row 1 of this tab is empty. Type the column names there, like name, email, status.
                                </p>
                            )
                        ) : tabName ? (
                            <p className={cn("flex gap-1.5 text-xs", allowNewTab ? "text-muted-foreground" : "text-amber-700 dark:text-amber-400")}>
                                {!allowNewTab && <AlertTriangleIcon className="mt-px size-3.5 shrink-0" />}
                                {missingTabNote ?? (allowNewTab ? `There is no "${tabName}" tab yet. It is created on the first run.` : `There is no "${tabName}" tab. Pick one above.`)}
                            </p>
                        ) : null
                    )}
                </div>
            )}
        </div>
    )
}
