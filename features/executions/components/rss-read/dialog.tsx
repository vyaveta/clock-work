"use client"

import { useState, type FormEvent } from "react"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ResultVariable, Section, VARIABLE_NAME_HINT, isVariableName } from "@/features/executions/components/shared/fields"
import { AsideTitle, NodeDialog } from "@/features/executions/components/shared/node-dialog"
import { RelativeTime } from "@/features/executions/components/history/client-bits"
import { FeedUrlsField, type FeedTest } from "@/features/rss/components/feed-urls-field"
import { MAX_FEEDS, MAX_READ_ITEMS, RSS_MAX_AGES, feedUrlProblem, parseFeedUrls, type RssMaxAge, type RssReadData } from "@/features/rss/config"
import type { VariableInfo } from "@/lib/workflow-variables"

type Errors = Partial<Record<"feedUrls" | "maxItems" | "variableName", string>>

const time = (value: string | null) => (value ? Date.parse(value) : 0)

/** Checks the feeds field; shared with the RSS Trigger dialog. */
export function feedUrlsError(text: string, allowVariables: boolean) {
    const urls = parseFeedUrls(text)
    if (!urls.length) return "Add at least one feed address."
    if (urls.length > MAX_FEEDS) return `Use up to ${MAX_FEEDS} feeds. Remove ${urls.length - MAX_FEEDS}.`
    return urls.map((url) => feedUrlProblem(url, allowVariables)).find(Boolean) ?? undefined
}

export function RssReadDialog({ open, onOpenChange, value, onSave, variables }: {
    open: boolean
    onOpenChange: (open: boolean) => void
    value: RssReadData
    onSave: (value: RssReadData) => void
    variables: VariableInfo[]
}) {
    const [form, setForm] = useState(value)
    const [maxItems, setMaxItems] = useState(String(value.maxItems))
    const [errors, setErrors] = useState<Errors>({})
    const [tests, setTests] = useState<FeedTest[]>([])
    // When the tests finished: the date filter in the preview counts back from here.
    const [testedAt, setTestedAt] = useState(0)

    // Each opening starts from the saved settings.
    const [wasOpen, setWasOpen] = useState(open)
    if (open !== wasOpen) {
        setWasOpen(open)
        if (open) {
            setForm(value)
            setMaxItems(String(value.maxItems))
            setErrors({})
            setTests([])
        }
    }

    const set = (changes: Partial<RssReadData>) => {
        setForm((current) => ({ ...current, ...changes }))
        setErrors({})
    }

    const save = (event: FormEvent) => {
        event.preventDefault()
        const next: Errors = {}
        next.feedUrls = feedUrlsError(form.feedUrls, true)
        const count = Number(maxItems)
        if (!Number.isInteger(count) || count < 1 || count > MAX_READ_ITEMS) next.maxItems = `Enter a whole number from 1 to ${MAX_READ_ITEMS}.`
        if (!isVariableName(form.variableName)) next.variableName = VARIABLE_NAME_HINT
        if (Object.values(next).some(Boolean)) return setErrors(next)
        onSave({ ...form, feedUrls: parseFeedUrls(form.feedUrls).join("\n"), maxItems: count })
        onOpenChange(false)
    }

    const tested = (done: FeedTest[]) => {
        setTests(done)
        setTestedAt(Date.now())
    }

    const name = isVariableName(form.variableName) ? form.variableName : "rss"
    // The preview follows the settings, as a run would: the feeds still in the field,
    // the date filter (undated articles left out) and how many.
    const urls = parseFeedUrls(form.feedUrls)
    const maxAge = RSS_MAX_AGES.find((age) => age.value === form.maxAge) ?? RSS_MAX_AGES[0]
    const count = Number(maxItems)
    const articles = tests
        .filter((test) => urls.includes(test.url))
        .flatMap((test) => (test.result?.ok ? test.result.items.map((item) => ({ ...item, feed: test.result?.ok ? test.result.title : "" })) : []))
    const preview = articles
        .filter((item) => !maxAge.ms || time(item.published) >= testedAt - maxAge.ms)
        .sort((a, b) => time(b.published) - time(a.published))
        .slice(0, Number.isInteger(count) && count >= 1 ? Math.min(count, 6) : 6)

    const aside = (
        <div className="space-y-6 text-sm">
            {articles.length > 0 && preview.length === 0 && (
                <div>
                    <AsideTitle>Newest articles</AsideTitle>
                    <p className="text-xs text-muted-foreground">
                        No tested article is from the {maxAge.label.toLowerCase()}, so a run now would return none.
                    </p>
                </div>
            )}
            {preview.length > 0 && (
                <div>
                    <AsideTitle>Newest articles</AsideTitle>
                    <ul className="space-y-3">
                        {preview.map((item, index) => (
                            <li key={`${item.link}-${index}`} className="min-w-0">
                                {item.link
                                    ? <a href={item.link} target="_blank" rel="noopener noreferrer" className="line-clamp-2 font-medium hover:underline">{item.title}</a>
                                    : <p className="line-clamp-2 font-medium">{item.title}</p>}
                                <p className="truncate text-xs text-muted-foreground">
                                    {item.feed}{item.published && <> · <RelativeTime date={item.published} /></>}
                                </p>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
            <div>
                <AsideTitle>Good to know</AsideTitle>
                <ul className="list-disc space-y-1.5 pl-4 text-xs text-muted-foreground">
                    <li>Every run reads the feeds again, so the same articles come back each time. To act once on each new article, use the RSS Trigger.</li>
                    <li>Give an AI step all the articles with <code className="font-mono text-foreground">{`{{json ${name}.items}}`}</code>, or use <code className="font-mono text-foreground">{`{{${name}.latest.link}}`}</code> for the newest one.</li>
                    <li>Reads RSS, Atom and JSON Feed. Addresses on private networks, like localhost or 192.168.x.x, are blocked.</li>
                    <li>If one feed fails, the others are still returned; the failure is listed in <code className="font-mono text-foreground">{`${name}.errors`}</code>.</li>
                </ul>
            </div>
        </div>
    )

    return (
        <NodeDialog
            open={open}
            onOpenChange={onOpenChange}
            icon="/logos/rss.svg"
            title="RSS Read"
            description="Reads the newest articles from RSS, Atom or JSON feeds each time the workflow runs."
            onSubmit={save}
            aside={aside}
        >
            <Section step={1} title="Feeds" description={`One address per line, up to ${MAX_FEEDS}.`}>
                <FeedUrlsField
                    id="rss-read-feeds"
                    value={form.feedUrls}
                    onChange={(feedUrls) => set({ feedUrls })}
                    error={errors.feedUrls}
                    variables={variables}
                    onTested={tested}
                />
            </Section>

            <Section step={2} title="Articles">
                <div className="grid gap-4 sm:grid-cols-2">
                    <Field data-invalid={!!errors.maxItems}>
                        <FieldLabel htmlFor="rss-read-max">How many</FieldLabel>
                        <Input
                            id="rss-read-max"
                            type="number"
                            inputMode="numeric"
                            min={1}
                            max={MAX_READ_ITEMS}
                            value={maxItems}
                            onChange={(event) => {
                                setMaxItems(event.target.value)
                                setErrors({})
                            }}
                            aria-invalid={!!errors.maxItems}
                        />
                        {errors.maxItems
                            ? <FieldError>{errors.maxItems}</FieldError>
                            : <FieldDescription>Newest first, from all feeds together. Up to {MAX_READ_ITEMS}.</FieldDescription>}
                    </Field>
                    <Field>
                        <FieldLabel htmlFor="rss-read-age">Published</FieldLabel>
                        <Select value={form.maxAge} onValueChange={(maxAge) => set({ maxAge: maxAge as RssMaxAge })}>
                            <SelectTrigger id="rss-read-age" className="w-full"><SelectValue /></SelectTrigger>
                            <SelectContent>
                                {RSS_MAX_AGES.map((age) => <SelectItem key={age.value} value={age.value}>{age.label}</SelectItem>)}
                            </SelectContent>
                        </Select>
                        <FieldDescription>{form.maxAge === "any" ? "No date filter." : "Articles without a date are left out."}</FieldDescription>
                    </Field>
                </div>
            </Section>

            <ResultVariable
                id="rss-read-variable"
                value={form.variableName}
                onChange={(variableName) => set({ variableName })}
                error={errors.variableName}
                fallback="rss"
                outputs={[
                    ["items", "The articles, newest first"],
                    ["latest.title", "Title of the newest article"],
                    ["latest.link", "Link to the newest article"],
                    ["latest.summary", "Short summary of the newest article"],
                    ["count", "How many articles were returned"],
                    ["feed.title", "Name of the first feed"],
                ]}
            />
        </NodeDialog>
    )
}
