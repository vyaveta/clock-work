"use client"

import { useEffect, useState, type FormEvent } from "react"
import { CalendarPlusIcon, CalendarSearchIcon, CalendarX2Icon, PencilIcon } from "lucide-react"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { GoogleAccountPanel } from "@/features/google/components/google-account-panel"
import type { VariableInfo } from "@/lib/workflow-variables"
import { ChoiceCards, Note, ResultVariable, Section, ToggleRow, VARIABLE_NAME_HINT, VariableChips, insertAtCursor, isVariableName, useLastTextField, type Choice } from "../shared/fields"
import { NodeDialog } from "../shared/node-dialog"
import { listMyCalendars } from "./actions"
import type { CalendarChoice } from "./calendar-api"
import { CALENDAR_OPERATIONS, CALENDAR_OUTPUTS, CALENDAR_RANGES, MAX_EVENTS, calendarProblem, type CalendarOperation, type CalendarRange, type GoogleCalendarData } from "./config"
import { LengthField, TimeZoneField, browserZone } from "./form-parts"
import { WHEN_HINT } from "./time"

const CHOICES: Choice<CalendarOperation>[] = [
    { value: "create", label: CALENDAR_OPERATIONS.create, description: "Add it, invite people, add a Meet link", icon: CalendarPlusIcon },
    { value: "find", label: CALENDAR_OPERATIONS.find, description: "List what is on today, this week…", icon: CalendarSearchIcon },
    { value: "update", label: CALENDAR_OPERATIONS.update, description: "Move it, rename it or add guests", icon: PencilIcon },
    { value: "delete", label: CALENDAR_OPERATIONS.delete, description: "Remove it from the calendar", icon: CalendarX2Icon, destructive: true },
]

/** The calendar to work in: the account's own, or another one Google lists. */
function CalendarField({ value, name, writable, reloadKey, onChange }: {
    value: string
    name: string
    writable: boolean
    reloadKey: number
    onChange: (id: string, name: string) => void
}) {
    const [loaded, setLoaded] = useState<{ calendars?: CalendarChoice[]; error?: string } | null>(null)
    useEffect(() => {
        let live = true
        listMyCalendars()
            .then((result) => { if (live) setLoaded(result) })
            .catch(() => { if (live) setLoaded({ error: "Could not load your calendars." }) })
        return () => { live = false }
    }, [reloadKey])

    const own = loaded?.calendars?.find((calendar) => calendar.primary)
    const others = (loaded?.calendars ?? []).filter((calendar) => !calendar.primary && (!writable || calendar.canEdit))
    const options = [{ id: "primary", name: own ? `My calendar (${own.name})` : "My calendar" }, ...others]
    // The saved choice stays listed while the others load, or if they cannot be loaded.
    if (!options.some((option) => option.id === value)) options.push({ id: value, name: name || value })

    return (
        <Field className="relative">
            <FieldLabel htmlFor="calendar-id">Calendar</FieldLabel>
            <Select value={value} onValueChange={(id) => onChange(id, id === "primary" ? "" : options.find((option) => option.id === id)?.name ?? "")}>
                <SelectTrigger id="calendar-id" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                    {options.map((option) => <SelectItem key={option.id} value={option.id}>{option.name}</SelectItem>)}
                </SelectContent>
            </Select>
            {loaded?.error && <FieldDescription>{loaded.error}</FieldDescription>}
        </Field>
    )
}

type Errors = Partial<Record<keyof GoogleCalendarData, string>>

export function GoogleCalendarDialog({ open, onOpenChange, value, onSave, variables }: {
    open: boolean
    onOpenChange: (open: boolean) => void
    value: GoogleCalendarData
    onSave: (value: GoogleCalendarData) => void
    variables: VariableInfo[]
}) {
    const [form, setForm] = useState(value)
    const [errors, setErrors] = useState<Errors>({})
    const [reloadKey, setReloadKey] = useState(0)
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

    const set = (changes: Partial<GoogleCalendarData>) => {
        setForm((current) => ({ ...current, ...changes }))
        setErrors({})
    }

    const operation = form.operation

    // A chip goes into the field used last, or the one this operation is usually about.
    const insertVariable = (token: string) => {
        const element = lastField.current()
        const field = (element?.name || (operation === "create" ? "title" : operation === "find" ? "search" : "calendarEvent")) as keyof GoogleCalendarData
        const text = form[field]
        if (typeof text === "string") set({ [field]: insertAtCursor(element, text, token) })
    }

    const save = (event: FormEvent) => {
        event.preventDefault()
        const next: Errors = {}
        const problem = calendarProblem(form)
        if (problem) next[problem.field] = problem.message
        if (!isVariableName(form.variableName)) next.variableName = VARIABLE_NAME_HINT
        if (Object.keys(next).length) return setErrors(next)
        onSave({
            ...form,
            title: form.title.trim(),
            start: form.start.trim(),
            end: form.end.trim(),
            location: form.location.trim(),
            guests: form.guests.trim(),
            calendarEvent: form.calendarEvent.trim(),
            from: form.from.trim(),
            to: form.to.trim(),
            search: form.search.trim(),
        })
        onOpenChange(false)
    }

    const textField = (field: "title" | "start" | "end" | "location" | "guests" | "calendarEvent" | "from" | "to" | "search", label: string, placeholder: string, description?: string) => (
        <Field data-invalid={!!errors[field]}>
            <FieldLabel htmlFor={`calendar-${field}`}>{label}</FieldLabel>
            <Input id={`calendar-${field}`} name={field} data-variables value={form[field]} onChange={(event) => set({ [field]: event.target.value })} placeholder={placeholder} aria-invalid={!!errors[field]} />
            {description && <FieldDescription>{description}</FieldDescription>}
            {errors[field] && <FieldError>{errors[field]}</FieldError>}
        </Field>
    )
    const calendarField = (writable: boolean) => (
        <CalendarField value={form.calendarId} name={form.calendarName} writable={writable} reloadKey={reloadKey} onChange={(calendarId, calendarName) => set({ calendarId, calendarName })} />
    )
    const zoneField = <TimeZoneField id="calendar-zone" value={form.timeZone} onChange={(timeZone) => set({ timeZone })} error={errors.timeZone} />
    const descriptionField = (label: string) => (
        <Field>
            <FieldLabel htmlFor="calendar-description">{label}</FieldLabel>
            <Textarea id="calendar-description" name="description" data-variables value={form.description} onChange={(event) => set({ description: event.target.value })} rows={4} className="max-h-60" placeholder="{{gemini}}" />
        </Field>
    )
    const meetToggle = (
        <ToggleRow checked={form.meet} onChange={(meet) => set({ meet })} title="Add a Google Meet link">
            {operation === "update" ? "Only if the event does not have one yet." : "The link is in the result as meetLink."}
        </ToggleRow>
    )

    return (
        <NodeDialog
            open={open}
            onOpenChange={onOpenChange}
            icon="/logos/googlecalendar.svg"
            title="Google Calendar"
            description="Create, find, change and delete events in your Google Calendar."
            onSubmit={save}
            onFocusCapture={lastField.onFocusCapture}
        >
            <GoogleAccountPanel need="calendar" onAccess={() => setReloadKey((current) => current + 1)} />

            <Section title="What should it do?">
                <ChoiceCards label="Operation" value={operation} onChange={(next) => set({ operation: next })} options={CHOICES} />
            </Section>

            <Section title={CALENDAR_OPERATIONS[operation]}>
                <div className="space-y-4">
                    {calendarField(operation !== "find")}

                    {operation === "create" && (
                        <>
                            {textField("title", "Title", "Interview with {{item.name}}")}
                            <div className="grid gap-4 sm:grid-cols-2">
                                {textField("start", "Starts", "tomorrow 15:00")}
                                {textField("end", "Ends (optional)", "tomorrow 16:00")}
                            </div>
                            <Note>{WHEN_HINT}</Note>
                            <div className="grid gap-4 sm:grid-cols-2">
                                <LengthField id="calendar-length" value={form.length} onChange={(length) => set({ length })} description="Used when “Ends” is empty." />
                                {zoneField}
                            </div>
                            {textField("location", "Location (optional)", "Room 4, or an address")}
                            {descriptionField("Description (optional)")}
                            {textField("guests", "Guests (optional)", "{{item.email}}, sam@example.com", "Email addresses, separated by commas.")}
                            {form.guests.trim() && (
                                <ToggleRow checked={form.notify} onChange={(notify) => set({ notify })} title="Email the guests an invitation">
                                    Turned off, the event is added without telling them.
                                </ToggleRow>
                            )}
                            {meetToggle}
                        </>
                    )}

                    {operation === "find" && (
                        <>
                            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_8rem]">
                                <Field className="relative">
                                    <FieldLabel htmlFor="calendar-range">When</FieldLabel>
                                    <Select value={form.range} onValueChange={(range) => set({ range: range as CalendarRange })}>
                                        <SelectTrigger id="calendar-range" className="w-full"><SelectValue /></SelectTrigger>
                                        <SelectContent>
                                            {Object.entries(CALENDAR_RANGES).map(([key, label]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}
                                        </SelectContent>
                                    </Select>
                                </Field>
                                <Field>
                                    <FieldLabel htmlFor="calendar-limit">At most</FieldLabel>
                                    <Input id="calendar-limit" type="number" min={1} max={MAX_EVENTS} value={form.limit} onChange={(event) => set({ limit: Math.min(Math.max(Math.round(Number(event.target.value)) || 1, 1), MAX_EVENTS) })} />
                                </Field>
                            </div>
                            {form.range === "custom" && (
                                <>
                                    <div className="grid gap-4 sm:grid-cols-2">
                                        {textField("from", "From", "today")}
                                        {textField("to", "To", "2026-12-31")}
                                    </div>
                                    <Note>{WHEN_HINT}</Note>
                                </>
                            )}
                            {textField("search", "Words to look for (optional)", "interview", "Searches titles, descriptions, places and guests.")}
                            {zoneField}
                        </>
                    )}

                    {operation === "update" && (
                        <>
                            {textField("calendarEvent", "Event", "{{calendar.id}}", "The event's id, or its link from Google Calendar.")}
                            <Note>Only what you fill in changes. A new start keeps the event&apos;s length.</Note>
                            {textField("title", "New title", "Leave empty to keep it")}
                            <div className="grid gap-4 sm:grid-cols-2">
                                {textField("start", "New start", "Leave empty to keep it")}
                                {textField("end", "New end", "Leave empty to keep it")}
                            </div>
                            <Note>{WHEN_HINT}</Note>
                            {zoneField}
                            {textField("location", "New location", "Leave empty to keep it")}
                            {descriptionField("New description")}
                            {textField("guests", "Add guests", "{{item.email}}", "Added to the people already invited.")}
                            <ToggleRow checked={form.notify} onChange={(notify) => set({ notify })} title="Email the guests about the change">
                                Turned off, the event changes without telling them.
                            </ToggleRow>
                            {meetToggle}
                        </>
                    )}

                    {operation === "delete" && (
                        <>
                            {textField("calendarEvent", "Event", "{{calendar.id}}", "The event's id, or its link from Google Calendar.")}
                            <ToggleRow checked={form.notify} onChange={(notify) => set({ notify })} title="Email the guests that it is cancelled">
                                Turned off, the event is removed without telling them.
                            </ToggleRow>
                        </>
                    )}

                    <VariableChips variables={variables} onInsert={insertVariable} />
                </div>
            </Section>

            <ResultVariable
                id="calendar-variable"
                value={form.variableName}
                onChange={(variableName) => set({ variableName })}
                error={errors.variableName}
                fallback="calendar"
                outputs={CALENDAR_OUTPUTS[operation]}
            />
        </NodeDialog>
    )
}
