"use client"

import { useEffect, useState, type FormEvent } from "react"
import { ChevronDownIcon, CircleAlertIcon, Loader2Icon, MailSearchIcon, PauseCircleIcon, RadioTowerIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { RelativeTime } from "@/features/executions/components/history/client-bits"
import { Note, ResultVariable, Section, Segmented, VARIABLE_NAME_HINT, isVariableName } from "@/features/executions/components/shared/fields"
import { AsideTitle, NodeDialog } from "@/features/executions/components/shared/node-dialog"
import { GoogleAccountPanel } from "@/features/google/components/google-account-panel"
import { cn } from "@/lib/utils"
import { GMAIL_FIELDS, GMAIL_INTERVALS, MAX_RUNS_PER_CHECK, checksPerMonth, gmailTriggerProblem, hasFilters, type GmailTriggerData } from "./config"
import { getGmailTriggerStatus, previewGmailMatches, type GmailPreview, type GmailTriggerStatus } from "./actions"

type Errors = Partial<Record<keyof GmailTriggerData, string>>

/** Where the saved trigger stands: watching, waiting for a save, or stopped. */
function TriggerStatus({ status }: { status: GmailTriggerStatus | null | undefined }) {
    if (status === undefined) return <p className="text-xs text-muted-foreground">Loading…</p>
    if (status === null) return <p className="text-xs text-muted-foreground">The status is not available right now.</p>
    if (!status.saved || !status.lastCheckedAt) {
        return (
            <p className="text-xs text-muted-foreground">
                {status.saved && status.active ? "Starting: the first check begins watching from now." : "Not watching yet. Save this, then save the workflow to start."}
            </p>
        )
    }
    return (
        <div className="space-y-2.5 text-xs">
            <p className="flex items-start gap-1.5">
                {status.stopped
                    ? <PauseCircleIcon className="mt-px size-3.5 shrink-0 text-amber-600" />
                    : <RadioTowerIcon className="mt-px size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />}
                <span>
                    {status.stopped
                        ? "Checks stopped. Save the workflow to start them again."
                        : <>Watching your mail{status.watchingSince && <> since <RelativeTime date={status.watchingSince} /></>}.</>}
                    {" "}Last check <RelativeTime date={status.lastCheckedAt} />.
                    {!status.stopped && status.nextCheckAt && <> Next check <RelativeTime date={status.nextCheckAt} />.</>}
                </span>
            </p>
            {status.lastError && <p className="flex gap-1 text-destructive"><CircleAlertIcon className="mt-px size-3 shrink-0" />{status.lastError}</p>}
            {status.lastEmail && (
                <p className="rounded-lg border bg-background p-2.5 text-muted-foreground">
                    Last run started by <span className="text-foreground">&ldquo;{status.lastEmail.subject || "no subject"}&rdquo;</span> from {status.lastEmail.from} <RelativeTime date={status.lastEmail.at} />.
                </p>
            )}
        </div>
    )
}

function ToggleRow({ checked, onChange, title, children }: { checked: boolean; onChange: (checked: boolean) => void; title: string; children: string }) {
    return (
        <label className="relative flex items-start gap-3 rounded-xl border bg-background p-3 text-sm">
            <Switch checked={checked} onCheckedChange={onChange} className="mt-0.5" />
            <span className="min-w-0">
                <span className="block font-medium">{title}</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">{children}</span>
            </span>
        </label>
    )
}

export function GmailTriggerDialog({ open, onOpenChange, nodeId, value, onSave }: {
    open: boolean
    onOpenChange: (open: boolean) => void
    nodeId: string
    value: GmailTriggerData
    onSave: (value: GmailTriggerData) => void
}) {
    const [form, setForm] = useState(value)
    const [errors, setErrors] = useState<Errors>({})
    // undefined while it loads, null when it could not be read.
    const [status, setStatus] = useState<GmailTriggerStatus | null | undefined>(undefined)
    const [more, setMore] = useState(!!(value.mailTo || value.mailSearch))
    const [preview, setPreview] = useState<GmailPreview | "loading" | null>(null)
    const [reloadKey, setReloadKey] = useState(0)

    // Each opening starts from the saved settings.
    const [wasOpen, setWasOpen] = useState(open)
    if (open !== wasOpen) {
        setWasOpen(open)
        if (open) {
            setForm(value)
            setErrors({})
            setPreview(null)
            setStatus(undefined)
            setMore(!!(value.mailTo || value.mailSearch))
        }
    }

    useEffect(() => {
        if (!open) return
        let current = true
        getGmailTriggerStatus(nodeId)
            .then((next) => { if (current) setStatus(next) })
            .catch(() => { if (current) setStatus(null) })
        return () => { current = false }
    }, [open, nodeId, reloadKey])

    const set = (changes: Partial<GmailTriggerData>) => {
        setForm((current) => ({ ...current, ...changes }))
        setErrors({})
        setPreview(null)
    }

    const save = (event: FormEvent) => {
        event.preventDefault()
        const next: Errors = {}
        const problem = gmailTriggerProblem(form)
        if (problem) next[problem.field] = problem.message
        if (!isVariableName(form.variableName)) next.variableName = VARIABLE_NAME_HINT
        if (Object.keys(next).length) {
            if (next.mailTo || next.mailSearch) setMore(true)
            return setErrors(next)
        }
        onSave({ ...form, mailFrom: form.mailFrom.trim(), mailTo: form.mailTo.trim(), mailSearch: form.mailSearch.trim() })
        onOpenChange(false)
    }

    const tryFilters = async () => {
        const problem = gmailTriggerProblem(form)
        if (problem) return setErrors({ [problem.field]: problem.message })
        setPreview("loading")
        const result = await previewGmailMatches(form as unknown as Record<string, unknown>).catch((): GmailPreview => ({ error: "Could not reach Gmail. Try again." }))
        setPreview(result)
    }

    const every = GMAIL_INTERVALS.find((interval) => interval.value === form.interval)?.label

    const aside = (
        <div className="space-y-6 text-sm">
            <div>
                <AsideTitle>Status</AsideTitle>
                <TriggerStatus status={status} />
            </div>
            <div>
                <AsideTitle>How it works</AsideTitle>
                <ul className="list-disc space-y-1.5 pl-4 text-xs text-muted-foreground">
                    <li>Only emails that arrive after you save the workflow start runs. Mail already in your Gmail doesn&apos;t.</li>
                    <li>Each matching email starts one run, oldest first: up to {MAX_RUNS_PER_CHECK} per check, the rest a minute later.</li>
                    <li>An email runs once, even if you change other settings later. Changing a filter starts watching again from that moment.</li>
                    <li>Gmail matches whole words: &ldquo;invoice&rdquo; doesn&apos;t find &ldquo;invoices&rdquo;.</li>
                    <li>The email&apos;s text is passed to the steps after this one, and shows in the run history.</li>
                    <li>Running the workflow by hand uses the newest matching email, so you can try the next steps.</li>
                </ul>
            </div>
        </div>
    )

    return (
        <NodeDialog
            open={open}
            onOpenChange={onOpenChange}
            icon={MailSearchIcon}
            title="Gmail Trigger"
            description="Starts this workflow when an email arrives that matches your filters."
            onSubmit={save}
            aside={aside}
        >
            <div className="rounded-lg border bg-muted/30 p-3 text-sm md:hidden">
                <AsideTitle>Status</AsideTitle>
                <TriggerStatus status={status} />
            </div>

            <GoogleAccountPanel need="gmailRead" onAccess={() => setReloadKey((current) => current + 1)} />

            <Section step={1} title="Which emails?" description="Leave a box empty to not filter on it. Separate several with commas.">
                <div className="space-y-4">
                    <Field data-invalid={!!errors.mailFrom}>
                        <FieldLabel htmlFor="gmail-from">From</FieldLabel>
                        <Input id="gmail-from" value={form.mailFrom} onChange={(event) => set({ mailFrom: event.target.value })} placeholder="boss@acme.com, @client.org" spellCheck={false} autoComplete="off" aria-invalid={!!errors.mailFrom} />
                        <FieldDescription>Email addresses, or a whole domain like @client.org.</FieldDescription>
                        {errors.mailFrom && <FieldError>{errors.mailFrom}</FieldError>}
                    </Field>

                    <Field data-invalid={!!errors.subjectWords}>
                        <FieldLabel htmlFor="gmail-subject">Subject has</FieldLabel>
                        <Input id="gmail-subject" value={form.subjectWords} onChange={(event) => set({ subjectWords: event.target.value })} placeholder="invoice, purchase order" aria-invalid={!!errors.subjectWords} />
                        <FieldDescription>Any one of these words or phrases.</FieldDescription>
                        {errors.subjectWords && <FieldError>{errors.subjectWords}</FieldError>}
                    </Field>

                    <Field data-invalid={!!errors.words}>
                        <div className="flex flex-wrap items-end justify-between gap-2">
                            <FieldLabel htmlFor="gmail-words">Mentions</FieldLabel>
                            <Segmented label="Match" value={form.wordsMatch} onChange={(wordsMatch) => set({ wordsMatch })} options={[{ value: "any", label: "Any of them" }, { value: "all", label: "All of them" }]} />
                        </div>
                        <Input id="gmail-words" value={form.words} onChange={(event) => set({ words: event.target.value })} placeholder="urgent, deadline" aria-invalid={!!errors.words} />
                        <FieldDescription>Words or phrases anywhere in the email, subject or message.</FieldDescription>
                        {errors.words && <FieldError>{errors.words}</FieldError>}
                    </Field>

                    <Field>
                        <FieldLabel htmlFor="gmail-exclude">Does not mention</FieldLabel>
                        <Input id="gmail-exclude" value={form.excludeWords} onChange={(event) => set({ excludeWords: event.target.value })} placeholder="unsubscribe, newsletter" />
                    </Field>

                    <div className="grid gap-4 sm:grid-cols-2">
                        <Field>
                            <FieldLabel>Files attached</FieldLabel>
                            <Segmented label="Files attached" value={form.attachment} onChange={(attachment) => set({ attachment })} className="w-full" options={[{ value: "any", label: "Either" }, { value: "with", label: "With files" }, { value: "without", label: "None" }]} />
                        </Field>
                        <Field className="relative">
                            <FieldLabel htmlFor="gmail-place">Look in</FieldLabel>
                            <Select value={form.place} onValueChange={(place) => set({ place: place as GmailTriggerData["place"] })}>
                                <SelectTrigger id="gmail-place" className="w-full"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="inbox">Inbox</SelectItem>
                                    <SelectItem value="primary">Inbox, Primary tab only</SelectItem>
                                    <SelectItem value="anywhere">All mail (not spam or trash)</SelectItem>
                                </SelectContent>
                            </Select>
                        </Field>
                    </div>

                    <label className="relative flex items-center gap-2 text-sm">
                        <Switch checked={form.unreadOnly} onCheckedChange={(unreadOnly) => set({ unreadOnly })} />
                        Only emails you haven&apos;t read yet
                    </label>

                    <Collapsible open={more} onOpenChange={setMore}>
                        <CollapsibleTrigger className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground">
                            <ChevronDownIcon className={cn("size-4 transition-transform", !more && "-rotate-90")} />
                            More options
                        </CollapsibleTrigger>
                        <CollapsibleContent className="mt-3 space-y-4">
                            <Field data-invalid={!!errors.mailTo}>
                                <FieldLabel htmlFor="gmail-to">Sent to</FieldLabel>
                                <Input id="gmail-to" value={form.mailTo} onChange={(event) => set({ mailTo: event.target.value })} placeholder="you+jobs@gmail.com" spellCheck={false} autoComplete="off" aria-invalid={!!errors.mailTo} />
                                <FieldDescription>One of your addresses or aliases, when you use several.</FieldDescription>
                                {errors.mailTo && <FieldError>{errors.mailTo}</FieldError>}
                            </Field>
                            <Field>
                                <FieldLabel htmlFor="gmail-search">Gmail search</FieldLabel>
                                <Input id="gmail-search" value={form.mailSearch} onChange={(event) => set({ mailSearch: event.target.value })} placeholder="label:invoices larger:1M" spellCheck={false} autoComplete="off" maxLength={500} />
                                <FieldDescription>Anything Gmail&apos;s own search box understands, added to the filters above.</FieldDescription>
                            </Field>
                        </CollapsibleContent>
                    </Collapsible>

                    {!hasFilters(form) && (
                        <Note tone="warning">No filters: every new email {form.place === "anywhere" ? "in your Gmail" : "in your inbox"} starts a run.</Note>
                    )}
                </div>

                <div className="space-y-2">
                    <Button type="button" variant="outline" size="sm" onClick={tryFilters} disabled={preview === "loading"}>
                        {preview === "loading" ? <Loader2Icon className="size-3.5 animate-spin" /> : <MailSearchIcon className="size-3.5" />}
                        Show matching emails
                    </Button>
                    {preview && preview !== "loading" && (
                        preview.error ? (
                            <p className="flex gap-1.5 text-xs text-destructive"><CircleAlertIcon className="mt-px size-3.5 shrink-0" />{preview.error}</p>
                        ) : !preview.matches?.length ? (
                            <p className="text-xs text-muted-foreground">No email in your Gmail matches these filters. They only need to match new mail, so this can be fine.</p>
                        ) : (
                            <div className="space-y-1.5">
                                <p className="text-xs text-muted-foreground">Your newest emails that match. Only new ones start runs.</p>
                                <ul className="divide-y rounded-lg border bg-background">
                                    {preview.matches.map((match) => (
                                        <li key={match.id} className="min-w-0 px-3 py-2 text-xs">
                                            <p className="truncate font-medium">{match.subject || "No subject"}</p>
                                            <p className="truncate text-muted-foreground">{match.from} · <RelativeTime date={match.date} /></p>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )
                    )}
                </div>
            </Section>

            <Section step={2} title="Keep it safe" description="A workflow that replies to email can set off endless loops. These keep it from answering itself.">
                <div className="space-y-2">
                    <ToggleRow checked={form.skipOwn} onChange={(skipOwn) => set({ skipOwn })} title="Skip emails you sent yourself">
                        Mail from your own address, such as the replies your workflow sends, never starts a run. To try the trigger by emailing yourself, turn this off.
                    </ToggleRow>
                    <ToggleRow checked={form.skipAutomatic} onChange={(skipAutomatic) => set({ skipAutomatic })} title="Skip out-of-office replies and bounces">
                        Automatic answers from other people&apos;s mail servers are ignored.
                    </ToggleRow>
                </div>
            </Section>

            <Section step={3} title="How often to check">
                <Field className="relative">
                    <Select value={String(form.interval)} onValueChange={(interval) => set({ interval: Number(interval) })}>
                        <SelectTrigger id="gmail-interval" aria-label="Check every" className="w-full sm:w-64"><SelectValue /></SelectTrigger>
                        <SelectContent>
                            {GMAIL_INTERVALS.map((interval) => <SelectItem key={interval.value} value={String(interval.value)}>Every {interval.label}</SelectItem>)}
                        </SelectContent>
                    </Select>
                    <FieldDescription>
                        About {checksPerMonth(form.interval).toLocaleString()} checks a month. A new email waits up to {every} to start its run. At most 100 runs start in an hour.
                    </FieldDescription>
                </Field>
                {form.interval < value.interval && status?.active && <Note>The shorter interval starts when you save the workflow.</Note>}
            </Section>

            <ResultVariable
                id="gmail-trigger-variable"
                value={form.variableName}
                onChange={(variableName) => set({ variableName })}
                error={errors.variableName}
                fallback="email"
                outputs={GMAIL_FIELDS}
            />
        </NodeDialog>
    )
}
