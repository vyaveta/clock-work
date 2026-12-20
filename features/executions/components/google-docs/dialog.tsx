"use client"

import { useState, type FormEvent } from "react"
import { createId } from "@paralleldrive/cuid2"
import { PlusIcon, Trash2Icon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { GoogleAccountPanel } from "@/features/google/components/google-account-panel"
import type { VariableInfo } from "@/lib/workflow-variables"
import { Note, ResultVariable, Section, ToggleRow, VariableChips, insertAtCursor, useLastTextField } from "../shared/fields"
import { AsideTitle, NodeDialog } from "../shared/node-dialog"
import {
    DOCS_OPERATIONS, DOCS_OUTPUTS, MAX_PAIRS, blankPair, docsOperation, docsProblem,
    type DocsField, type DocsOperation, type DocsPair, type GoogleDocsData,
} from "./config"

type Errors = Partial<Record<DocsField, string>>
type TextName = "driveFile" | "driveFolder" | "title" | "content"

export function GoogleDocsDialog({ open, onOpenChange, value, onSave, variables }: {
    open: boolean
    onOpenChange: (open: boolean) => void
    value: GoogleDocsData
    onSave: (value: GoogleDocsData) => void
    variables: VariableInfo[]
}) {
    const [form, setForm] = useState(value)
    const [errors, setErrors] = useState<Errors>({})
    const lastField = useLastTextField()

    // Each opening starts from the saved settings.
    const [wasOpen, setWasOpen] = useState(open)
    if (open !== wasOpen) {
        setWasOpen(open)
        if (open) {
            setForm(value)
            setErrors({})
        }
    }

    const set = (changes: Partial<GoogleDocsData>) => {
        setForm((current) => ({ ...current, ...changes }))
        setErrors({})
    }
    const updatePair = (id: string, patch: Partial<DocsPair>) => set({ pairs: form.pairs.map((pair) => pair.id === id ? { ...pair, ...patch } : pair) })

    const { operation } = form
    const info = docsOperation(operation)
    const usesDocument = operation !== "create"
    const makesDocument = operation === "create" || operation === "template"
    const usesPairs = operation === "template" || operation === "replace"

    // A chip goes into the field used last: a setting, or the "replace with" of a row.
    const insertVariable = (token: string) => {
        const element = lastField.current()
        const name = element?.name ?? ""
        if (name === "driveFile" || name === "driveFolder" || name === "title" || name === "content") return set({ [name]: insertAtCursor(element, form[name as TextName], token) })
        const [kind, id] = name.split(":")
        if (kind === "with") {
            const pair = form.pairs.find((item) => item.id === id)
            if (pair) return updatePair(id, { replaceWith: insertAtCursor(element, pair.replaceWith, token) })
        }
        if (operation === "create" || operation === "append") set({ content: insertAtCursor(null, form.content, token) })
        else if (usesPairs) {
            const last = form.pairs.at(-1)
            if (last) updatePair(last.id, { replaceWith: last.replaceWith + token })
        }
    }

    const save = (event: FormEvent) => {
        event.preventDefault()
        const pairs = usesPairs ? form.pairs.filter((pair) => pair.find || pair.replaceWith) : []
        const next: GoogleDocsData = { ...form, driveFile: usesDocument ? form.driveFile.trim() : "", driveFolder: makesDocument ? form.driveFolder.trim() : "", pairs }
        const problem = docsProblem(next)
        if (problem) return setErrors({ [problem.field]: problem.message })
        onSave(next)
        onOpenChange(false)
    }

    const input = (name: TextName, label: string, placeholder: string, help?: string, optional?: boolean) => (
        <Field data-invalid={!!errors[name]}>
            <FieldLabel htmlFor={`docs-${name}`}>{label}<span className="text-xs font-normal text-muted-foreground">{optional ? "Optional" : "Required"}</span></FieldLabel>
            <Input
                id={`docs-${name}`}
                name={name}
                data-variables
                value={form[name]}
                onChange={(event) => set({ [name]: event.target.value })}
                placeholder={placeholder}
                spellCheck={false}
                autoComplete="off"
                aria-invalid={!!errors[name]}
                className="font-mono text-[13px]"
            />
            {errors[name] ? <FieldError>{errors[name]}</FieldError> : help ? <FieldDescription>{help}</FieldDescription> : null}
        </Field>
    )

    return (
        <NodeDialog
            open={open}
            onOpenChange={onOpenChange}
            icon="/logos/googledocs.svg"
            title="Google Docs"
            description="Creates, fills in, changes or reads a Google document."
            onSubmit={save}
            onFocusCapture={lastField.onFocusCapture}
            footer={<>Uses your Google account. Google charges nothing for this.</>}
            aside={(
                <>
                    <AsideTitle>{info.label}</AsideTitle>
                    <p className="text-xs text-muted-foreground">{info.hint}</p>
                    <div className="mt-6">
                        <AsideTitle>How it works</AsideTitle>
                        <ul className="list-disc space-y-2 pl-4 text-xs text-muted-foreground">
                            <li>It uses the same Google connection as the Google Drive step, so connect Google once and allow Drive.</li>
                            <li>
                                For a letter, offer or invoice for each customer, write one template document with placeholders like <span className="font-mono text-foreground">[name]</span>,
                                and put <span className="font-medium text-foreground">Fill in a template</span> inside a <span className="font-medium text-foreground">For each item</span> step.
                                Each row gets a document of its own.
                            </li>
                            <li>The text to find is matched exactly, capitals included. Pick placeholders no other text in the document uses.</li>
                            <li>A change is asked for once. If Google does not answer, the step stops and says so, so nothing is made twice.</li>
                        </ul>
                    </div>
                </>
            )}
        >
            <GoogleAccountPanel need="drive" />

            <Section title="What to do">
                <Select value={operation} onValueChange={(next) => set({ operation: next as DocsOperation })}>
                    <SelectTrigger aria-label="What to do" className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                        {DOCS_OPERATIONS.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}
                    </SelectContent>
                </Select>

                {usesDocument && input("driveFile", operation === "template" ? "Template document" : "Document", "https://docs.google.com/document/d/…  or  {{doc.id}}", operation === "template" ? "Copied for each run. The template is never changed." : "A link or an id. A variable from an earlier step works too.")}
                {makesDocument && input("title", "Name of the new document", "Offer letter for {{item.Name}}")}
                {makesDocument && input("driveFolder", "Folder", "A folder link or id", "Leave empty to save it at the top of My Drive.", true)}

                {(operation === "create" || operation === "append") && (
                    <Field data-invalid={!!errors.content}>
                        <FieldLabel htmlFor="docs-content">{operation === "create" ? "Text" : "Text to add"}<span className="text-xs font-normal text-muted-foreground">{operation === "create" ? "Optional" : "Required"}</span></FieldLabel>
                        <Textarea
                            id="docs-content"
                            name="content"
                            data-variables
                            value={form.content}
                            onChange={(event) => set({ content: event.target.value })}
                            rows={6}
                            className="max-h-72"
                            placeholder="Plain text. Variables like {{item.Name}} are filled in."
                            aria-invalid={!!errors.content}
                        />
                        {errors.content ? <FieldError>{errors.content}</FieldError> : <FieldDescription>Plain text. Formatting is not kept.</FieldDescription>}
                    </Field>
                )}
                {operation === "append" && (
                    <ToggleRow checked={form.newLine} onChange={(newLine) => set({ newLine })} title="Start on a new line">
                        Puts the text on a line of its own, after what is already there.
                    </ToggleRow>
                )}

                {usesPairs && (
                    <div className="space-y-2">
                        <p className="text-sm font-medium">Placeholders to replace</p>
                        {form.pairs.map((pair, index) => (
                            <div key={pair.id} className="flex items-start gap-2">
                                <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2">
                                <Input
                                    name={`find:${pair.id}`}
                                    aria-label={`Placeholder ${index + 1}: text to find`}
                                    value={pair.find}
                                    onChange={(event) => updatePair(pair.id, { find: event.target.value })}
                                    placeholder="[name]"
                                    spellCheck={false}
                                    autoComplete="off"
                                    className="font-mono text-[13px]"
                                />
                                <Input
                                    name={`with:${pair.id}`}
                                    data-variables
                                    aria-label={`Placeholder ${index + 1}: replace it with`}
                                    value={pair.replaceWith}
                                    onChange={(event) => updatePair(pair.id, { replaceWith: event.target.value })}
                                    placeholder="{{item.Name}}"
                                    spellCheck={false}
                                    autoComplete="off"
                                    className="font-mono text-[13px]"
                                />
                                </div>
                                <Button type="button" variant="ghost" size="icon" className="size-9 text-muted-foreground" aria-label={`Remove placeholder ${index + 1}`} onClick={() => set({ pairs: form.pairs.filter((item) => item.id !== pair.id) })}>
                                    <Trash2Icon className="size-4" />
                                </Button>
                            </div>
                        ))}
                        {errors.pairs && <p className="text-xs text-destructive">{errors.pairs}</p>}
                        <Button type="button" variant="outline" size="sm" disabled={form.pairs.length >= MAX_PAIRS} onClick={() => set({ pairs: [...form.pairs, blankPair(createId())] })}>
                            <PlusIcon className="size-4" />Add a placeholder
                        </Button>
                    </div>
                )}
                <VariableChips variables={variables} onInsert={insertVariable} />
            </Section>

            {operation === "template" && (
                <Note>The copy keeps the template&apos;s formatting. Replaced text takes the style of the placeholder it replaces.</Note>
            )}

            <ResultVariable
                id="docs-variable"
                value={form.variableName}
                onChange={(variableName) => set({ variableName })}
                error={errors.variableName}
                fallback="doc"
                outputs={DOCS_OUTPUTS[operation]}
            />
        </NodeDialog>
    )
}
