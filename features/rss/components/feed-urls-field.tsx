"use client"

import { useRef, useState } from "react"
import { CircleAlertIcon, CircleCheckIcon, Loader2Icon, SearchCheckIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { FieldError } from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"
import { HAS_TOKEN, VariableChips, insertAtCursor } from "@/features/executions/components/shared/fields"
import { RelativeTime } from "@/features/executions/components/history/client-bits"
import type { VariableInfo } from "@/lib/workflow-variables"
import { cn } from "@/lib/utils"
import { previewFeed, type FeedPreview } from "../actions"
import { MAX_FEEDS, parseFeedUrls, shortUrl } from "../config"

export type FeedTest = { url: string; result: FeedPreview | null }

const FORMATS = { rss: "RSS", rdf: "RSS 1.0", atom: "Atom", json: "JSON Feed" } as const

const failed = (error: string): FeedPreview => ({ ok: false, error, suggestions: [] })

/**
 * Feed addresses, one per line, with a Test button that reads each feed and offers
 * the feed a web page links to when a page address was pasted.
 */
export function FeedUrlsField({ id, value, onChange, error, variables, onTested }: {
    id: string
    value: string
    onChange: (value: string) => void
    error?: string
    /** Variables from earlier steps; leave out where variables are not allowed (the trigger). */
    variables?: VariableInfo[]
    /** Every finished test, for a preview elsewhere in the dialog. */
    onTested?: (tests: FeedTest[]) => void
}) {
    const [tests, setTests] = useState<FeedTest[]>([])
    const textarea = useRef<HTMLTextAreaElement | null>(null)
    const urls = parseFeedUrls(value)
    const testable = urls.filter((url) => !HAS_TOKEN.test(url)).slice(0, MAX_FEEDS)
    const testing = tests.some((test) => test.result === null)
    // Results stay for addresses still in the field.
    const shown = tests.filter((test) => urls.includes(test.url))

    const run = async (targets: string[], keep: FeedTest[]) => {
        setTests([...keep, ...targets.map((url) => ({ url, result: null }))])
        const results = await Promise.all(targets.map(async (url) => ({
            url,
            result: await previewFeed(url).catch(() => failed("Could not test this feed. Try again.")),
        })))
        const done = [...keep, ...results]
        setTests(done)
        onTested?.(done)
    }

    const pickFeed = (from: string, to: string) => {
        onChange(value.split("\n").map((line) => (line.trim() === from ? to : line)).join("\n"))
        void run([to], tests.filter((test) => test.url !== from && test.url !== to && test.result !== null))
    }

    return (
        <div className="space-y-2.5">
            <Textarea
                id={id}
                ref={textarea}
                value={value}
                onChange={(event) => onChange(event.target.value)}
                aria-invalid={!!error}
                spellCheck={false}
                autoComplete="off"
                rows={Math.min(Math.max(urls.length + 1, 3), 8)}
                placeholder={"https://example.com/feed\nhttps://news.example.org/rss.xml"}
                className="min-h-20 font-mono text-sm"
            />
            {variables && (
                <VariableChips
                    variables={variables}
                    onInsert={(token) => onChange(insertAtCursor(textarea.current, value, token))}
                    empty={<>You can also use a variable from an earlier step, like {"{{sheet.row.feed}}"}.</>}
                />
            )}
            {error && <FieldError>{error}</FieldError>}

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <Button type="button" variant="outline" size="sm" disabled={!testable.length || testing} onClick={() => run(testable, [])} data-pika="free">
                    {testing ? <Loader2Icon className="size-3.5 animate-spin" /> : <SearchCheckIcon className="size-3.5" />}
                    {testable.length > 1 ? "Test feeds" : "Test feed"}
                </Button>
                <p className="text-xs text-muted-foreground">
                    {urls.length > testable.length && testable.length
                        ? "Addresses with variables are checked when the workflow runs."
                        : "Pasted a site's home page? Test finds its feed."}
                </p>
            </div>

            {shown.length > 0 && (
                <ul className="space-y-1.5" aria-live="polite">
                    {shown.map(({ url, result }) => (
                        <li key={url} className={cn("rounded-lg border bg-background px-3 py-2 text-xs", result && !result.ok && "border-destructive/30")}>
                            {result === null ? (
                                <span className="flex items-center gap-2 text-muted-foreground">
                                    <Loader2Icon className="size-3.5 shrink-0 animate-spin" />Reading {shortUrl(url)}…
                                </span>
                            ) : result.ok ? (
                                <div className="flex items-start gap-2">
                                    <CircleCheckIcon className="mt-px size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                                    <div className="min-w-0">
                                        <p className="truncate">
                                            <span className="font-medium">{result.title}</span>
                                            <span className="text-muted-foreground"> · {result.count} {result.count === 1 ? "article" : "articles"} · {FORMATS[result.format]}</span>
                                        </p>
                                        {result.items[0] ? (
                                            // The date stays visible when a long title is cut short.
                                            <p className="flex min-w-0 gap-1 text-muted-foreground">
                                                <span className="truncate">Newest: {result.items[0].title}</span>
                                                {result.items[0].published && <span className="shrink-0">· <RelativeTime date={result.items[0].published} /></span>}
                                            </p>
                                        ) : (
                                            <p className="text-muted-foreground">The feed is empty right now.</p>
                                        )}
                                    </div>
                                </div>
                            ) : (
                                <div className="flex items-start gap-2">
                                    <CircleAlertIcon className="mt-px size-3.5 shrink-0 text-destructive" />
                                    <div className="min-w-0 flex-1 space-y-1.5">
                                        <p className="break-words"><span className="font-medium">{shortUrl(url)}</span>: {result.error}</p>
                                        {result.suggestions.map((feed) => (
                                            <div key={feed.url} className="flex items-center justify-between gap-2 rounded-md bg-muted/50 py-1 pr-1 pl-2">
                                                <span className="min-w-0 truncate" title={feed.url}>{feed.title || shortUrl(feed.url)}</span>
                                                <Button type="button" size="sm" variant="secondary" className="h-6 shrink-0 px-2 text-xs" onClick={() => pickFeed(url, feed.url)}>
                                                    Use this feed
                                                </Button>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    )
}
