"use client"

import { useState, type FormEvent } from "react"
import { ExternalLinkIcon, ScanSearchIcon, TriangleAlertIcon } from "lucide-react"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"
import { CredentialSelect } from "@/features/credentials/components/credential-select"
import { GoogleAccountPanel } from "@/features/google/components/google-account-panel"
import { SheetPicker } from "@/features/google/components/sheet-picker"
import type { VariableInfo } from "@/lib/workflow-variables"
import { Note, ResultVariable, Section, Segmented, ToggleRow, VariableChips, insertAtCursor, useLastTextField } from "../shared/fields"
import { AsideTitle, NodeDialog } from "../shared/node-dialog"
import { APIFY_FIELDS, EXAMPLES, MAX_ITEMS, WAIT_OPTIONS, apifyProblem, parseActor, readInputJson, type ApifyData, type ApifyField } from "./config"

type Errors = Partial<Record<ApifyField, string>>

/** True when `position` is between a pair of quotes, so a variable put there is already inside a text value. */
function insideString(text: string, position: number) {
    let inside = false
    for (let index = 0; index < position; index++) {
        if (text[index] === "\\" && inside) index++
        else if (text[index] === '"') inside = !inside
    }
    return inside
}

export function ApifyDialog({ open, onOpenChange, value, onSave, variables }: {
    open: boolean
    onOpenChange: (open: boolean) => void
    value: ApifyData
    onSave: (value: ApifyData) => void
    variables: VariableInfo[]
}) {
    const [form, setForm] = useState(value)
    const [errors, setErrors] = useState<Errors>({})
    const [headers, setHeaders] = useState<string[]>([])
    const [reloadKey, setReloadKey] = useState(0)
    const lastField = useLastTextField()

    // Each opening starts from the saved settings.
    const [wasOpen, setWasOpen] = useState(open)
    if (open !== wasOpen) {
        setWasOpen(open)
        if (open) {
            setForm(value)
            setErrors({})
            setHeaders([])
        }
    }

    const set = (changes: Partial<ApifyData>) => {
        setForm((current) => ({ ...current, ...changes }))
        setErrors({})
    }

    // A chip goes into the input, as a text value: inside quotes already, or with quotes of its own.
    const insertVariable = (token: string) => {
        const element = lastField.current()
        const target = element && element.name === "input" ? element : null
        const at = target?.selectionStart ?? form.input.length
        const quoted = insideString(form.input, at) ? token : `"${token}"`
        set({ input: insertAtCursor(target, form.input, quoted) })
    }

    const save = (event: FormEvent) => {
        event.preventDefault()
        const next: ApifyData = {
            ...form,
            actor: form.actor.trim(),
            maxCostUsd: form.maxCostUsd.trim(),
            fields: form.fields.trim(),
            spreadsheet: form.spreadsheet.trim(),
            sheetName: form.sheetName.trim(),
            sheetColumns: form.sheetColumns.trim(),
            uniqueBy: form.uniqueBy.trim(),
        }
        const problem = apifyProblem(next)
        if (problem) return setErrors({ [problem.field]: problem.message })
        onSave(next)
        onOpenChange(false)
    }

    const parsedInput = readInputJson(form.input)
    const typed = form.input.trim().length > 0
    const chosen = EXAMPLES.find((example) => example.actor === form.actor.trim())
    const actor = parseActor(form.actor)

    const startFrom = (example: (typeof EXAMPLES)[number]) => set({
        actor: example.actor,
        input: JSON.stringify(example.input, null, 2),
        maxItems: example.maxItems,
    })

    return (
        <NodeDialog
            open={open}
            onOpenChange={onOpenChange}
            icon={ScanSearchIcon}
            title="Apify"
            description="Runs an Apify Actor, a ready-made scraper, and gives the items it finds to the next steps."
            onSubmit={save}
            onFocusCapture={lastField.onFocusCapture}
            footer={<>Apify bills the run to your own Apify account.</>}
            aside={(
                <>
                    <AsideTitle>How it works</AsideTitle>
                    <ul className="list-disc space-y-2 pl-4 text-xs text-muted-foreground">
                        <li>The step starts the <span className="font-medium text-foreground">Actor</span> with your input, waits until it has finished, then reads its items. Nothing runs twice if the workflow is retried.</li>
                        <li>The items come out as a list. Use <span className="font-medium text-foreground">For each</span> to go through them one by one, like {"{{item.title}}"}, or save them all to a Google Sheet right here.</li>
                        <li>Run the Actor once in the Apify Console to see the fields its items have. Those are the names to use after this step.</li>
                        <li>The step stops the run, and fails, when it takes longer than the time you set.</li>
                    </ul>

                    <div className="mt-6">
                        <AsideTitle>Good to know</AsideTitle>
                        <ul className="list-disc space-y-2 pl-4 text-xs text-muted-foreground">
                            <li>Your token stays in <span className="font-medium text-foreground">Credentials</span>. It is never saved in the workflow or shown in its history.</li>
                            <li>Apify has a free plan with some usage included each month. Check Apify&apos;s pricing page for what it covers today.</li>
                            <li>Scrape only what you are allowed to. Some sites do not permit it, and personal data comes with rules of its own.</li>
                        </ul>
                    </div>
                </>
            )}
        >
            <Section title="Your Apify account" description="The API token of the Apify account that pays for the run.">
                <CredentialSelect
                    type="APIFY"
                    enabled={open}
                    value={form.credentialId}
                    onChange={(credentialId) => set({ credentialId })}
                    error={errors.credentialId ? { message: errors.credentialId } : undefined}
                />
            </Section>

            <Section title="What to scrape" description="Start from an example, or paste the Actor you want from the Apify Store.">
                <div className="space-y-2">
                    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Examples" data-pika="free">
                        {EXAMPLES.map((example) => (
                            <button
                                key={example.id}
                                type="button"
                                onClick={() => startFrom(example)}
                                aria-pressed={chosen?.id === example.id}
                                className={cn(
                                    "rounded-full border px-3 py-1 text-xs transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                                    chosen?.id === example.id ? "border-primary/50 bg-primary/10 font-medium text-primary" : "bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground",
                                )}
                            >
                                {example.label}
                            </button>
                        ))}
                    </div>
                    {chosen && <p className="text-xs text-muted-foreground">{chosen.hint}</p>}
                </div>

                <Field data-invalid={!!errors.actor}>
                    <FieldLabel htmlFor="apify-actor">Actor</FieldLabel>
                    <Input
                        id="apify-actor"
                        name="actor"
                        value={form.actor}
                        onChange={(event) => set({ actor: event.target.value })}
                        placeholder="apify/website-content-crawler"
                        spellCheck={false}
                        autoComplete="off"
                        className="font-mono text-sm"
                        aria-invalid={!!errors.actor}
                    />
                    {errors.actor
                        ? <FieldError>{errors.actor}</FieldError>
                        : (
                            <FieldDescription>
                                Write it as username/name, or paste the Actor&apos;s link.{" "}
                                <a href="https://apify.com/store" target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-primary underline-offset-2 hover:underline">
                                    Browse the Apify Store<ExternalLinkIcon className="size-3" />
                                </a>
                                {actor.ok && form.actor.trim() !== actor.label && <> Runs <span className="font-mono">{actor.label}</span>.</>}
                            </FieldDescription>
                        )}
                </Field>

                <Field data-invalid={!!errors.input}>
                    <div className="flex items-end justify-between gap-3">
                        <FieldLabel htmlFor="apify-input">Input</FieldLabel>
                        {parsedInput.ok && typed && (
                            <button
                                type="button"
                                onClick={() => set({ input: JSON.stringify(parsedInput.value, null, 2) })}
                                className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                            >
                                Tidy up
                            </button>
                        )}
                    </div>
                    <Textarea
                        id="apify-input"
                        name="input"
                        data-variables
                        value={form.input}
                        onChange={(event) => set({ input: event.target.value })}
                        rows={9}
                        spellCheck={false}
                        className="max-h-80 font-mono text-xs leading-relaxed"
                        placeholder={'{\n  "startUrls": [{ "url": "https://example.com" }]\n}'}
                        aria-invalid={!!errors.input}
                    />
                    {errors.input
                        ? <FieldError>{errors.input}</FieldError>
                        : !parsedInput.ok && typed
                            ? <p className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400"><TriangleAlertIcon className="mt-px size-3.5 shrink-0" />{parsedInput.message}</p>
                            : <FieldDescription>The Actor&apos;s settings, written as JSON. Each Actor&apos;s page in the Apify Store lists what it takes.</FieldDescription>}
                </Field>
                <VariableChips
                    variables={variables}
                    onInsert={insertVariable}
                    empty={<>Put a variable inside quotes to use it, like {"\"{{item.url}}\""}. A value that is only a variable keeps its type: a list stays a list.</>}
                />
            </Section>

            <Section title="Limits" description="Keep a run small and cheap. Start low, then raise it once the result looks right.">
                <div className="grid gap-4 sm:grid-cols-2">
                    <Field data-invalid={!!errors.maxItems}>
                        <FieldLabel htmlFor="apify-max-items">Most items</FieldLabel>
                        <Input
                            id="apify-max-items"
                            type="number"
                            inputMode="numeric"
                            min={1}
                            max={MAX_ITEMS}
                            value={Number.isFinite(form.maxItems) ? form.maxItems : ""}
                            onChange={(event) => set({ maxItems: event.target.value === "" ? Number.NaN : Number(event.target.value) })}
                            aria-invalid={!!errors.maxItems}
                        />
                        {errors.maxItems ? <FieldError>{errors.maxItems}</FieldError> : <FieldDescription>Up to {MAX_ITEMS.toLocaleString()}. Also asks the Actor to stop collecting at this many, where it can.</FieldDescription>}
                    </Field>
                    <Field data-invalid={!!errors.maxCostUsd}>
                        <FieldLabel htmlFor="apify-max-cost">Cost limit (US dollars)</FieldLabel>
                        <div className="relative">
                            <span className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-sm text-muted-foreground">$</span>
                            <Input
                                id="apify-max-cost"
                                inputMode="decimal"
                                value={form.maxCostUsd}
                                onChange={(event) => set({ maxCostUsd: event.target.value.replace(/[^\d.]/g, "") })}
                                placeholder="No limit"
                                className="pl-6"
                                aria-invalid={!!errors.maxCostUsd}
                            />
                        </div>
                        {errors.maxCostUsd ? <FieldError>{errors.maxCostUsd}</FieldError> : <FieldDescription>Asks Apify to stop the run once it would cost more. Not every Actor honours it, so keep the items and time low too.</FieldDescription>}
                    </Field>
                </div>

                <div className="space-y-1.5">
                    <p className="text-sm font-medium">Stop it after</p>
                    <Segmented
                        label="Longest wait"
                        value={String(form.waitMinutes)}
                        onChange={(minutes) => set({ waitMinutes: Number(minutes) })}
                        options={WAIT_OPTIONS.map((minutes) => ({ value: String(minutes), label: `${minutes} min` }))}
                        className="w-full sm:w-auto [&>button]:px-2 sm:[&>button]:px-3"
                    />
                    <p className="text-xs text-muted-foreground">If the Actor has not finished by then, it is stopped and the step fails.</p>
                </div>

                <Field data-invalid={!!errors.fields}>
                    <FieldLabel htmlFor="apify-fields">Keep only these fields <span className="font-normal text-muted-foreground">(optional)</span></FieldLabel>
                    <Input
                        id="apify-fields"
                        name="fields"
                        value={form.fields}
                        onChange={(event) => set({ fields: event.target.value })}
                        placeholder="title, url, location"
                        spellCheck={false}
                        autoComplete="off"
                        aria-invalid={!!errors.fields}
                    />
                    {errors.fields ? <FieldError>{errors.fields}</FieldError> : <FieldDescription>Separate them with commas. Empty keeps everything. Fewer fields means a lighter run history.</FieldDescription>}
                </Field>
            </Section>

            <ToggleRow checked={form.saveToSheet} onChange={(saveToSheet) => set({ saveToSheet })} title="Also save the items to a Google Sheet">
                One row per item, added at the end of the tab. The first row names the columns.
            </ToggleRow>

            {form.saveToSheet && (
                <Section title="Google Sheet" description="Where the rows go.">
                    <GoogleAccountPanel need="sheets" onAccess={() => setReloadKey((current) => current + 1)} />
                    <SheetPicker
                        id="apify-sheet"
                        value={{ spreadsheet: form.spreadsheet, sheetName: form.sheetName }}
                        onChange={(next) => set(next)}
                        onColumns={setHeaders}
                        allowNewTab
                        missingTabNote={`There is no "${form.sheetName.trim()}" tab yet. This step creates it on the first run, with the items' fields as columns.`}
                        reloadKey={reloadKey}
                        error={errors.spreadsheet ?? errors.sheetName}
                    />

                    <Field data-invalid={!!errors.sheetColumns}>
                        <FieldLabel htmlFor="apify-columns">Columns <span className="font-normal text-muted-foreground">(optional)</span></FieldLabel>
                        <Input
                            id="apify-columns"
                            name="sheetColumns"
                            value={form.sheetColumns}
                            onChange={(event) => set({ sheetColumns: event.target.value })}
                            placeholder="title, company, url"
                            spellCheck={false}
                            autoComplete="off"
                            aria-invalid={!!errors.sheetColumns}
                        />
                        {errors.sheetColumns
                            ? <FieldError>{errors.sheetColumns}</FieldError>
                            : (
                                <FieldDescription>
                                    {headers.length
                                        ? <>This tab&apos;s columns are used: <span className="font-mono">{headers.filter(Boolean).slice(0, 8).join(", ")}{headers.length > 8 ? ", …" : ""}</span>. List fields here to write only some of them.</>
                                        : <>The fields to write, separated by commas. Empty writes every field that holds plain text or a number.</>}
                                </FieldDescription>
                            )}
                    </Field>

                    <Field data-invalid={!!errors.uniqueBy}>
                        <FieldLabel htmlFor="apify-unique">Skip rows already in the sheet <span className="font-normal text-muted-foreground">(optional)</span></FieldLabel>
                        <Input
                            id="apify-unique"
                            name="uniqueBy"
                            value={form.uniqueBy}
                            onChange={(event) => set({ uniqueBy: event.target.value })}
                            placeholder="url"
                            spellCheck={false}
                            autoComplete="off"
                            aria-invalid={!!errors.uniqueBy}
                        />
                        {errors.uniqueBy ? <FieldError>{errors.uniqueBy}</FieldError> : <FieldDescription>A field that is different for every item, like url or id. An item whose value is already in that column is not added again.</FieldDescription>}
                    </Field>

                    <Note>Values are saved as they are, so text that starts with = stays text and never runs as a formula.</Note>
                </Section>
            )}

            <ResultVariable
                id="apify-variable"
                value={form.variableName}
                onChange={(variableName) => set({ variableName })}
                error={errors.variableName}
                fallback="apify"
                outputs={APIFY_FIELDS}
            />
        </NodeDialog>
    )
}
