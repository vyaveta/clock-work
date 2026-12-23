"use client"

/* eslint-disable @next/next/no-img-element -- the pictures are in the person's own storage; next/image would need every host allow-listed, and would send them through this server */

import { useEffect, useRef, useState } from "react"
import { CheckCircle2Icon, CircleAlertIcon, FileTextIcon, FilmIcon, ImageOffIcon, Loader2Icon, RotateCcwIcon, SearchCheckIcon, TriangleAlertIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { VariableChips, insertAtCursor } from "@/features/executions/components/shared/fields"
import type { VariableInfo } from "@/lib/workflow-variables"
import { cn } from "@/lib/utils"
import { useCheckLinks, useLinkUses, useResetLinkUses } from "../hooks/use-assets"
import { formatDimensions, formatSize } from "../lib/format"
import { kindOfFile } from "../lib/kinds"
import { directLink, isWebAddress, linkName, parseLinks } from "../lib/links"
import type { CheckedLink, PickKind } from "../types"

/** Rows shown before "Show all": enough to see that the links work, without a wall of pictures. */
const SHOWN = 6

const FORMAT_NAMES: Record<string, string> = { "image/jpeg": "JPEG", "image/webp": "WebP", "image/svg+xml": "SVG", "video/quicktime": "MOV", "video/webm": "WebM" }
const formatOf = (mimeType: string) => FORMAT_NAMES[mimeType] ?? mimeType.split("/").at(-1)?.split(".").at(-1)?.toUpperCase() ?? ""

/** The file as the browser can show it, straight from the person's storage. An icon when it is not a picture, or can't be shown here. */
function LinkThumb({ link, name }: { link: string; name: string }) {
    const [failed, setFailed] = useState<string | null>(null)
    const src = directLink(link)
    const kind = kindOfFile({ name, type: "" })
    const Icon = kind === "video" ? FilmIcon : kind === "document" ? FileTextIcon : failed === src ? ImageOffIcon : null
    const frame = "size-11 shrink-0 rounded-lg border bg-muted"
    return Icon
        ? <span className={cn("flex items-center justify-center text-muted-foreground", frame)}><Icon className="size-4.5" /></span>
        : <img src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(src)} className={cn("object-cover", frame)} />
}

/** What "Check links" found out about one link. */
function CheckNote({ result, kind }: { result: CheckedLink | null; kind: PickKind }) {
    if (result === null) return <p className="flex items-center gap-1.5 text-muted-foreground"><Loader2Icon className="size-3 shrink-0 animate-spin" />Looking at it…</p>
    if (!result.ok) return <p className="flex gap-1.5 text-destructive"><CircleAlertIcon className="mt-0.5 size-3 shrink-0" /><span className="min-w-0 break-words">{result.message}</span></p>
    const { file } = result
    const details = [formatDimensions(file), formatOf(file.mimeType), file.sizeBytes === null ? "" : formatSize(file.sizeBytes)].filter(Boolean).join(" · ")
    const other = kind !== "any" && file.kind !== kind
    const problem = other ? `This is ${file.kind === "image" ? "a picture" : `a ${file.kind}`}, so the step passes it over.` : kind === "document" ? null : result.instagram
    return (
        <>
            <p className="flex items-center gap-1.5 text-muted-foreground"><CheckCircle2Icon className="size-3 shrink-0 text-emerald-600 dark:text-emerald-400" /><span>{details || "It opens"}</span></p>
            {problem && <p className="flex gap-1.5 text-amber-700 dark:text-amber-400"><TriangleAlertIcon className="mt-0.5 size-3 shrink-0" /><span className="min-w-0 break-words">{problem}</span></p>}
        </>
    )
}

/**
 * Links to files in the person's own storage, one per line with an optional caption, shown as small pictures loaded
 * straight from there. "Check links" asks the server to look at each file, the way a run will.
 */
export function LinksField({ id, nodeId, value, onChange, error, kind, counts, variables }: {
    id: string
    nodeId: string
    value: string
    onChange: (value: string) => void
    error?: string
    kind: PickKind
    /** The step goes through the links one by one, so which ones are used matters. */
    counts: boolean
    variables: VariableInfo[]
}) {
    const textarea = useRef<HTMLTextAreaElement>(null)
    const [all, setAll] = useState(false)
    const { results, checking, check } = useCheckLinks()
    const uses = useLinkUses(nodeId, counts)
    const reset = useResetLinkUses()

    // The box is near the top of a long form, so a message about it is brought into view: Save would otherwise seem to do nothing.
    const problem = useRef<HTMLParagraphElement>(null)
    useEffect(() => {
        if (error) problem.current?.scrollIntoView({ block: "nearest" })
    }, [error])

    const lines = parseLinks(value)
    const written = [...new Map(lines.filter((line) => !line.hasVariables && isWebAddress(line.link)).map((line) => [line.link, line])).values()]
    const shown = all ? written : written.slice(0, SHOWN)
    const used = new Map(uses.data?.used.map((use) => [use.link, use.count]))
    const usedHere = written.filter((line) => used.has(line.link)).length

    return (
        <div className="space-y-2.5">
            <Textarea
                id={id}
                ref={textarea}
                value={value}
                onChange={(event) => onChange(event.target.value)}
                aria-label="Links to your files, one per line"
                aria-invalid={!!error}
                spellCheck={false}
                autoComplete="off"
                wrap="off"
                rows={Math.min(Math.max(lines.length + 1, 4), 10)}
                placeholder={"https://my-storage.com/beach.jpg | A sunny day at the beach\nhttps://my-storage.com/sunset.jpg"}
                className="max-h-56 min-h-24 overflow-auto font-mono text-xs whitespace-pre md:text-xs"
            />
            {error && <p ref={problem} role="alert" className="text-xs text-destructive">{error}</p>}
            <VariableChips
                variables={variables}
                onInsert={(token) => onChange(insertAtCursor(textarea.current, value, token))}
                empty={<>A link can also come from an earlier step, such as one row of your own database, {"{{supabase.row.image_url}}"}, or all of them, {"{{supabase.rows}}"}.</>}
            />

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <Button type="button" variant="outline" size="sm" disabled={!written.length || checking} onClick={() => check(written.map((line) => line.link))} data-pika="free">
                    {checking ? <Loader2Icon className="size-3.5 animate-spin" /> : <SearchCheckIcon className="size-3.5" />}
                    {written.length > 1 ? "Check links" : "Check link"}
                </Button>
                <p className="text-xs text-muted-foreground">
                    {lines.some((line) => line.hasVariables) ? "Links from variables are checked when the workflow runs. A list of rows gives one file for each row, with the text in its “caption” column." : "Sees whether each file opens for everyone, and what it is."}
                </p>
            </div>

            {written.length > 0 && (
                <div className="overflow-hidden rounded-xl border bg-background">
                    <ul className="max-h-80 divide-y overflow-y-auto" aria-live="polite">
                        {shown.map(({ link, caption }) => {
                            const name = linkName(link)
                            const times = used.get(link)
                            return (
                                <li key={link} className="flex items-start gap-3 px-3 py-2 text-xs">
                                    <LinkThumb link={link} name={name} />
                                    <div className="min-w-0 flex-1 space-y-0.5">
                                        <div className="flex items-baseline justify-between gap-3">
                                            <p className="truncate text-sm font-medium" title={link}>{name}</p>
                                            {counts && times !== undefined && <span className="shrink-0 text-muted-foreground">Used {times === 1 ? "once" : `${times} times`}</span>}
                                        </div>
                                        {caption && <p className="truncate text-muted-foreground" title={caption}>{caption}</p>}
                                        {link in results && <CheckNote result={results[link]} kind={kind} />}
                                    </div>
                                </li>
                            )
                        })}
                    </ul>
                    {written.length > SHOWN && (
                        <button type="button" onClick={() => setAll(!all)} data-pika="free" className="w-full border-t bg-muted/30 px-3 py-1.5 text-left text-xs font-medium text-primary hover:underline">
                            {all ? "Show fewer" : `Show all ${written.length}`}
                        </button>
                    )}
                </div>
            )}

            {/* Links a variable gave are counted too, so the total can be more than the list above shows. */}
            {counts && !!uses.data?.total && (
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span>{written.length ? `${usedHere} of ${written.length} used so far` : `${uses.data.total} used so far`}</span>
                    <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" disabled={reset.isPending} onClick={() => reset.mutate({ nodeId })}>
                        {reset.isPending ? <Loader2Icon className="size-3 animate-spin" /> : <RotateCcwIcon className="size-3" />}Mark all as not used
                    </Button>
                </div>
            )}
        </div>
    )
}
