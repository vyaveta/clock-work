"use client"

import { useEffect, useState } from "react"
import { ArrowUpRightIcon, FileTextIcon, FolderIcon, FolderSearchIcon, Loader2Icon, XIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { RelativeTime } from "@/features/executions/components/history/client-bits"
import { browseDrive, getDriveItem, type DriveItem } from "./actions"
import { parseDriveId } from "./config"

const hasVariable = (value: string) => value.includes("{{")

/**
 * A file or folder in Drive: paste its link, pick it from a list, or fill it in with a variable.
 * A chosen link shows the item's name, so it is clear which one it is.
 */
export function DriveField({ id, name, label, kind, value, onChange, error, hint, reloadKey = 0 }: {
    id: string
    /** The form field, so variable chips know where to insert. */
    name: string
    label: string
    kind: "file" | "folder"
    value: string
    onChange: (value: string) => void
    error?: string
    hint?: string
    /** Change to ask Google again, e.g. after connecting. */
    reloadKey?: number
}) {
    const [browsing, setBrowsing] = useState(false)
    const [search, setSearch] = useState("")
    const [results, setResults] = useState<{ key: string; items?: DriveItem[]; error?: string } | null>(null)
    const [chosen, setChosen] = useState<{ key: string; item?: DriveItem; error?: string } | null>(null)

    const text = value.trim()
    const lookup = text && !hasVariable(text) && parseDriveId(text) !== "root" ? `${text}|${reloadKey}` : ""
    const searchKey = browsing ? `${search.trim()}|${reloadKey}` : ""

    useEffect(() => {
        if (!lookup) return
        let live = true
        const timer = window.setTimeout(() => {
            getDriveItem(text)
                .catch(() => ({ item: undefined, error: "Could not reach Google Drive." }))
                .then((found) => { if (live) setChosen({ key: lookup, ...found }) })
        }, 450)
        return () => { live = false; window.clearTimeout(timer) }
    }, [lookup, text])

    useEffect(() => {
        if (!searchKey) return
        let live = true
        const timer = window.setTimeout(() => {
            browseDrive(search, kind)
                .catch(() => ({ items: undefined, error: "Could not reach Google Drive." }))
                .then((found) => { if (live) setResults({ key: searchKey, ...found }) })
        }, search.trim() ? 350 : 0)
        return () => { live = false; window.clearTimeout(timer) }
    }, [searchKey, search, kind])

    const current = chosen?.key === lookup ? chosen : null
    const list = results?.key === searchKey ? results : null
    const Icon = kind === "folder" ? FolderIcon : FileTextIcon

    return (
        <Field data-invalid={!!error}>
            <FieldLabel htmlFor={id}>{label}</FieldLabel>
            <div className="flex gap-2">
                <Input
                    id={id}
                    name={name}
                    data-variables
                    value={value}
                    onChange={(event) => onChange(event.target.value)}
                    placeholder={`Paste a ${kind} link, or browse`}
                    aria-invalid={!!error}
                    spellCheck={false}
                    autoComplete="off"
                />
                <Button type="button" variant="outline" className="shrink-0" onClick={() => setBrowsing((open) => !open)} aria-expanded={browsing}>
                    {browsing ? <XIcon className="size-4" /> : <FolderSearchIcon className="size-4" />}
                    {browsing ? "Close" : "Browse"}
                </Button>
            </div>

            {browsing && (
                <div className="space-y-2 rounded-xl border bg-muted/25 p-2.5">
                    <Input
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                        // Enter would save the whole dialog.
                        onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault() }}
                        placeholder={`Search your ${kind}s by name`}
                        aria-label={`Search your ${kind}s by name`}
                        className="bg-background"
                        autoFocus
                    />
                    {!list ? (
                        <p className="flex items-center gap-2 px-1 py-1.5 text-xs text-muted-foreground"><Loader2Icon className="size-3.5 animate-spin" />Looking in your Drive…</p>
                    ) : list.error ? (
                        <p className="px-1 py-1.5 text-xs text-destructive">{list.error}</p>
                    ) : !list.items?.length ? (
                        <p className="px-1 py-1.5 text-xs text-muted-foreground">{search.trim() ? `No ${kind} with that name.` : `No ${kind}s yet.`}</p>
                    ) : (
                        <ul className="max-h-56 overflow-y-auto">
                            {list.items.map((item) => (
                                <li key={item.id}>
                                    <button
                                        type="button"
                                        onClick={() => { onChange(item.link); setBrowsing(false); setSearch("") }}
                                        className="flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-background"
                                    >
                                        <Icon className="size-4 shrink-0 text-muted-foreground" />
                                        <span className="min-w-0 flex-1 truncate">{item.name}</span>
                                        <span className="shrink-0 text-xs text-muted-foreground">
                                            {kind === "file" && `${item.type.startsWith("application/") ? "File" : item.type} · `}
                                            {item.modified && <RelativeTime date={item.modified} />}
                                        </span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            )}

            {!browsing && lookup && (
                !current ? (
                    <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Loader2Icon className="size-3 animate-spin" />Checking the link…</p>
                ) : current.item ? (
                    <p className="flex min-w-0 items-center gap-1.5 text-xs">
                        <Icon className="size-3.5 shrink-0 text-primary" />
                        <span className="truncate font-medium">{current.item.name}</span>
                        <a href={current.item.link} target="_blank" rel="noreferrer" className="inline-flex shrink-0 items-center gap-0.5 font-medium text-primary hover:underline">
                            Open<ArrowUpRightIcon className="size-3" />
                        </a>
                    </p>
                ) : <p className="text-xs text-amber-700 dark:text-amber-400">{current.error}</p>
            )}
            {!browsing && hasVariable(text) && <FieldDescription>Filled in when the workflow runs.</FieldDescription>}
            {hint && !text && <FieldDescription>{hint}</FieldDescription>}
            {error && <FieldError>{error}</FieldError>}
        </Field>
    )
}
