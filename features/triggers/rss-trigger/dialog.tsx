"use client"

import { useEffect, useState, type FormEvent } from "react"
import { CircleAlertIcon, PauseCircleIcon, RadioTowerIcon } from "lucide-react"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Note, ResultVariable, Section, VARIABLE_NAME_HINT, isVariableName } from "@/features/executions/components/shared/fields"
import { AsideTitle, NodeDialog } from "@/features/executions/components/shared/node-dialog"
import { RelativeTime } from "@/features/executions/components/history/client-bits"
import { feedUrlsError } from "@/features/executions/components/rss-read/dialog"
import { FeedUrlsField } from "@/features/rss/components/feed-urls-field"
import { ARTICLE_FIELDS, MAX_FEEDS, MAX_RUNS_PER_CHECK, RSS_INTERVALS, checksPerMonth, parseFeedUrls, shortUrl, type RssTriggerData } from "@/features/rss/config"
import { getRssTriggerStatus, type RssTriggerStatus } from "./actions"

type Errors = Partial<Record<"feedUrls" | "variableName", string>>

/** Where the saved trigger stands: watching, waiting for a save, or stopped. */
function TriggerStatus({ status, feedsChanged }: { status: RssTriggerStatus | null; feedsChanged: boolean }) {
    if (!status) return <p className="text-xs text-muted-foreground">Loading…</p>
    if (!status.saved || !status.lastCheckedAt) {
        return (
            <p className="text-xs text-muted-foreground">
                {status.saved && status.active ? "Starting: the first check records the articles already in the feeds." : "Not watching yet. Save this, then save the workflow to start."}
            </p>
        )
    }
    const stopped = status.stopped
    return (
        <div className="space-y-3 text-xs">
            <p className="flex items-start gap-1.5">
                {stopped
                    ? <PauseCircleIcon className="mt-px size-3.5 shrink-0 text-amber-600" />
                    : <RadioTowerIcon className="mt-px size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />}
                <span>
                    {stopped ? "Checks stopped. Save the workflow to start them again." : "Watching."}
                    {status.lastCheckedAt && <> Last check <RelativeTime date={status.lastCheckedAt} />.</>}
                    {!stopped && status.nextCheckAt && <> Next <RelativeTime date={status.nextCheckAt} />.</>}
                </span>
            </p>
            {feedsChanged && <p className="text-muted-foreground">You changed the feeds. The new ones are read when you save the workflow.</p>}
            <ul className="space-y-2.5">
                {status.feeds.map((feed) => (
                    <li key={feed.url} className="min-w-0 rounded-lg border bg-background p-2.5">
                        <p className="truncate font-medium" title={feed.url}>{feed.title || shortUrl(feed.url)}</p>
                        {feed.newest && (
                            <p className="mt-0.5 line-clamp-2 text-muted-foreground">
                                Latest: {feed.newest.link
                                    ? <a href={feed.newest.link} target="_blank" rel="noopener noreferrer" className="text-foreground hover:underline">{feed.newest.title}</a>
                                    : <span className="text-foreground">{feed.newest.title}</span>}
                                {feed.newest.published && <> · <RelativeTime date={feed.newest.published} /></>}
                            </p>
                        )}
                        {feed.error && (
                            <p className="mt-1 flex gap-1 text-destructive"><CircleAlertIcon className="mt-px size-3 shrink-0" />{feed.error}</p>
                        )}
                        {feed.waitingUntil && (
                            <p className="mt-0.5 text-muted-foreground">Next read <RelativeTime date={feed.waitingUntil} />{feed.error ? ", after the error" : ", as the feed asks"}.</p>
                        )}
                    </li>
                ))}
            </ul>
        </div>
    )
}

export function RssTriggerDialog({ open, onOpenChange, nodeId, value, onSave }: {
    open: boolean
    onOpenChange: (open: boolean) => void
    nodeId: string
    value: RssTriggerData
    onSave: (value: RssTriggerData) => void
}) {
    const [form, setForm] = useState(value)
    const [errors, setErrors] = useState<Errors>({})
    const [status, setStatus] = useState<RssTriggerStatus | null>(null)

    // Each opening starts from the saved settings.
    const [wasOpen, setWasOpen] = useState(open)
    if (open !== wasOpen) {
        setWasOpen(open)
        if (open) {
            setForm(value)
            setErrors({})
        }
    }

    useEffect(() => {
        if (!open) return
        let current = true
        getRssTriggerStatus(nodeId)
            .then((next) => { if (current) setStatus(next) })
            .catch(() => { if (current) setStatus(null) })
        return () => { current = false }
    }, [open, nodeId])

    const set = (changes: Partial<RssTriggerData>) => {
        setForm((current) => ({ ...current, ...changes }))
        setErrors({})
    }

    const save = (event: FormEvent) => {
        event.preventDefault()
        const next: Errors = { feedUrls: feedUrlsError(form.feedUrls, false) }
        if (!isVariableName(form.variableName)) next.variableName = VARIABLE_NAME_HINT
        if (Object.values(next).some(Boolean)) return setErrors(next)
        onSave({ ...form, feedUrls: parseFeedUrls(form.feedUrls).join("\n") })
        onOpenChange(false)
    }

    const savedUrls = new Set(status?.feeds.map((feed) => feed.url))
    const feedsChanged = !!status?.feeds.length && parseFeedUrls(form.feedUrls).some((url) => !savedUrls.has(url))

    const aside = (
        <div className="space-y-6 text-sm">
            <div>
                <AsideTitle>Status</AsideTitle>
                <TriggerStatus status={status} feedsChanged={feedsChanged} />
            </div>
            <div>
                <AsideTitle>How it works</AsideTitle>
                <ul className="list-disc space-y-1.5 pl-4 text-xs text-muted-foreground">
                    <li>Articles already in the feeds when you save the workflow don&apos;t start runs. Only new ones do.</li>
                    <li>Each new article starts one run, oldest first: up to {MAX_RUNS_PER_CHECK} per check, the rest 5 minutes later.</li>
                    <li>An article runs once, even when it is in two feeds or its feed edits it later.</li>
                    <li>Feeds that ask to be read less often are respected. A failing feed is retried less and less often, at most once a day.</li>
                    <li>Running the workflow by hand uses the newest article, so you can try the next steps.</li>
                </ul>
            </div>
        </div>
    )

    return (
        <NodeDialog
            open={open}
            onOpenChange={onOpenChange}
            icon="/logos/rss.svg"
            title="RSS Trigger"
            description="Starts this workflow for each new article in RSS, Atom or JSON feeds."
            onSubmit={save}
            aside={aside}
        >
            {/* Narrow screens hide the aside, but the status matters there too. */}
            <div className="rounded-lg border bg-muted/30 p-3 text-sm md:hidden">
                <AsideTitle>Status</AsideTitle>
                <TriggerStatus status={status} feedsChanged={feedsChanged} />
            </div>

            <Section step={1} title="Feeds to watch" description={`One address per line, up to ${MAX_FEEDS}.`}>
                <FeedUrlsField id="rss-trigger-feeds" value={form.feedUrls} onChange={(feedUrls) => set({ feedUrls })} error={errors.feedUrls} />
            </Section>

            <Section step={2} title="How often to check">
                <Field>
                    <FieldLabel htmlFor="rss-trigger-interval" className="sr-only">Check every</FieldLabel>
                    <Select value={String(form.interval)} onValueChange={(interval) => set({ interval: Number(interval) })}>
                        <SelectTrigger id="rss-trigger-interval" className="w-full sm:w-64">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            {RSS_INTERVALS.map((interval) => (
                                <SelectItem key={interval.value} value={String(interval.value)}>Every {interval.label}</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                    <FieldDescription>
                        About {checksPerMonth(form.interval).toLocaleString()} checks a month. Checking less often uses fewer resources; a new article then waits up to {RSS_INTERVALS.find((interval) => interval.value === form.interval)?.label} to start its run.
                    </FieldDescription>
                </Field>
                {form.interval < value.interval && status?.active && (
                    <Note>The shorter interval starts when you save the workflow.</Note>
                )}
            </Section>

            <ResultVariable
                id="rss-trigger-variable"
                value={form.variableName}
                onChange={(variableName) => set({ variableName })}
                error={errors.variableName}
                fallback="article"
                outputs={ARTICLE_FIELDS}
            />
        </NodeDialog>
    )
}
