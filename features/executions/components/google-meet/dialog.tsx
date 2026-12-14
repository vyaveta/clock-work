"use client"

import { useState, type FormEvent } from "react"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { GoogleAccountPanel } from "@/features/google/components/google-account-panel"
import type { VariableInfo } from "@/lib/workflow-variables"
import { LengthField, TimeZoneField, browserZone } from "../google-calendar/form-parts"
import { WHEN_HINT } from "../google-calendar/time"
import { Note, ResultVariable, Section, ToggleRow, VARIABLE_NAME_HINT, VariableChips, insertAtCursor, isVariableName, useLastTextField } from "../shared/fields"
import { NodeDialog } from "../shared/node-dialog"
import { MEET_OUTPUTS, meetProblem, type GoogleMeetData } from "./config"

type Errors = Partial<Record<keyof GoogleMeetData, string>>

export function GoogleMeetDialog({ open, onOpenChange, value, onSave, variables }: {
    open: boolean
    onOpenChange: (open: boolean) => void
    value: GoogleMeetData
    onSave: (value: GoogleMeetData) => void
    variables: VariableInfo[]
}) {
    const [form, setForm] = useState(value)
    const [errors, setErrors] = useState<Errors>({})
    const lastField = useLastTextField()

    // Each opening starts from the saved settings. A new step takes the time zone of whoever is setting it up.
    const [wasOpen, setWasOpen] = useState(open)
    if (open !== wasOpen) {
        setWasOpen(open)
        if (open) {
            setForm({ ...value, timeZone: value.timeZone || browserZone() })
            setErrors({})
        }
    }

    const set = (changes: Partial<GoogleMeetData>) => {
        setForm((current) => ({ ...current, ...changes }))
        setErrors({})
    }

    // A chip goes into the field used last, or the title.
    const insertVariable = (token: string) => {
        const element = lastField.current()
        const field = (element?.name || "title") as keyof GoogleMeetData
        const text = form[field]
        if (typeof text === "string") set({ [field]: insertAtCursor(element, text, token) })
    }

    const save = (event: FormEvent) => {
        event.preventDefault()
        const next: Errors = {}
        const problem = meetProblem(form)
        if (problem) next[problem.field] = problem.message
        if (!isVariableName(form.variableName)) next.variableName = VARIABLE_NAME_HINT
        if (Object.keys(next).length) return setErrors(next)
        onSave({ ...form, title: form.title.trim(), start: form.start.trim(), guests: form.guests.trim() })
        onOpenChange(false)
    }

    const textField = (field: "title" | "start" | "guests", label: string, placeholder: string, description?: string) => (
        <Field data-invalid={!!errors[field]}>
            <FieldLabel htmlFor={`meet-${field}`}>{label}</FieldLabel>
            <Input id={`meet-${field}`} name={field} data-variables value={form[field]} onChange={(event) => set({ [field]: event.target.value })} placeholder={placeholder} aria-invalid={!!errors[field]} />
            {description && <FieldDescription>{description}</FieldDescription>}
            {errors[field] && <FieldError>{errors[field]}</FieldError>}
        </Field>
    )

    return (
        <NodeDialog
            open={open}
            onOpenChange={onOpenChange}
            icon="/logos/googlemeet.svg"
            title="Google Meet"
            description="Schedule a meeting and get its link, ready for a later step."
            onSubmit={save}
            onFocusCapture={lastField.onFocusCapture}
        >
            <GoogleAccountPanel need="calendar" />

            <Section title="The meeting">
                <div className="space-y-4">
                    {textField("title", "Title", "Interview with {{item.name}}")}
                    {textField("start", "Starts", "tomorrow 15:00, or now")}
                    <Note>{WHEN_HINT}</Note>
                    <div className="grid gap-4 sm:grid-cols-2">
                        <LengthField id="meet-length" value={form.length} onChange={(length) => set({ length })} />
                        <TimeZoneField id="meet-zone" value={form.timeZone} onChange={(timeZone) => set({ timeZone })} error={errors.timeZone} />
                    </div>
                    {textField("guests", "Guests (optional)", "{{item.email}}, sam@example.com", "They're added to the event. Leave empty to share the link yourself, for example with a Gmail step.")}
                    {form.guests.trim() && (
                        <ToggleRow checked={form.notify} onChange={(notify) => set({ notify })} title="Google emails them an invitation">
                            Turn this off if a later Gmail step sends the link, so they don&apos;t get two emails.
                        </ToggleRow>
                    )}
                    <Field>
                        <FieldLabel htmlFor="meet-description">Description (optional)</FieldLabel>
                        <Textarea id="meet-description" name="description" data-variables value={form.description} onChange={(event) => set({ description: event.target.value })} rows={3} className="max-h-60" placeholder="What the meeting is about" />
                    </Field>
                    <VariableChips variables={variables} onInsert={insertVariable} />
                </div>
            </Section>

            <ResultVariable
                id="meet-variable"
                value={form.variableName}
                onChange={(variableName) => set({ variableName })}
                error={errors.variableName}
                fallback="meet"
                outputs={MEET_OUTPUTS}
            />
        </NodeDialog>
    )
}
