"use client"

// The "when" fields shared by the Google Calendar and Google Meet settings.

import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

const LENGTHS = [15, 30, 45, 60, 90, 120, 180, 240, 480]
const lengthLabel = (minutes: number) => minutes < 60 || minutes % 15 ? `${minutes} minutes` : minutes === 60 ? "1 hour" : `${minutes / 60} hours`

export const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"
const ZONES = (() => {
    try {
        return Intl.supportedValuesOf("timeZone")
    } catch {
        return [] as string[]
    }
})()

/** How long a new event runs when no end is given. A saved length outside the list stays selectable. */
export function LengthField({ id, value, onChange, description }: {
    id: string
    value: number
    onChange: (minutes: number) => void
    description?: string
}) {
    return (
        <Field className="relative">
            <FieldLabel htmlFor={id}>Lasts</FieldLabel>
            <Select value={String(value)} onValueChange={(minutes) => onChange(Number(minutes))}>
                <SelectTrigger id={id} className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                    {[...new Set([...LENGTHS, value])].sort((a, b) => a - b).map((minutes) => <SelectItem key={minutes} value={String(minutes)}>{lengthLabel(minutes)}</SelectItem>)}
                </SelectContent>
            </Select>
            {description && <FieldDescription>{description}</FieldDescription>}
        </Field>
    )
}

/** The zone that typed times are in, with a shortcut back to the browser's own. */
export function TimeZoneField({ id, value, onChange, error }: {
    id: string
    value: string
    onChange: (zone: string) => void
    error?: string
}) {
    return (
        <Field data-invalid={!!error}>
            <FieldLabel htmlFor={id}>Time zone</FieldLabel>
            <Input id={id} list={`${id}-list`} value={value} onChange={(event) => onChange(event.target.value.trim())} spellCheck={false} aria-invalid={!!error} />
            <datalist id={`${id}-list`}>{ZONES.map((zone) => <option key={zone} value={zone} />)}</datalist>
            {value !== browserZone() && (
                <FieldDescription>
                    <button type="button" className="text-primary hover:underline" onClick={() => onChange(browserZone())}>Use my time zone ({browserZone()})</button>
                </FieldDescription>
            )}
            {error && <FieldError>{error}</FieldError>}
        </Field>
    )
}
