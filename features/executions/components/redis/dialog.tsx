"use client"

import { useState, type FormEvent } from "react"
import { createId } from "@paralleldrive/cuid2"
import { PlusIcon, Trash2Icon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { CredentialSelect } from "@/features/credentials/components/credential-select"
import { cn } from "@/lib/utils"
import type { VariableInfo } from "@/lib/workflow-variables"
import { Note, ResultVariable, Section, Segmented, ToggleRow, VariableChips, insertAtCursor, useLastTextField } from "../shared/fields"
import { AsideTitle, NodeDialog } from "../shared/node-dialog"
import {
    ACTION_GROUPS, DEFAULT_MAX, EXPIRY_UNITS, MAX_HASH_FIELDS, MAX_ITEMS, REDIS_ACTIONS, actionInfo, blankHashField, hashField, redisFields, redisProblem,
    usesExpiry, usesSide, usesValue,
    type ExpiryUnit, type HashField, type RedisAction, type RedisData,
} from "./config"

/** Errors keyed by the name of the input they belong to. */
type Errors = Record<string, string>

type TextField = "key" | "value" | "expireAmount" | "by" | "start" | "stop" | "max" | "fieldNames"
const TEXT_FIELDS: readonly string[] = ["key", "value", "expireAmount", "by", "start", "stop", "max", "fieldNames"]

/** Drops the rows nothing was typed in, and trims what is kept: what is saved is what is checked. */
function tidy(form: RedisData): RedisData {
    return {
        ...form,
        key: form.action === "delete" ? form.key.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).join("\n") : form.key.trim(),
        expireAmount: form.expireAmount.trim(),
        by: form.by.trim(),
        start: form.start.trim(),
        stop: form.stop.trim(),
        max: form.max.trim(),
        fieldsVariable: form.fieldsVariable.trim(),
        fields: form.fields.filter((field) => field.name.trim() || field.value.trim()).map((field) => ({ ...field, name: field.name.trim() })),
    }
}

export function RedisDialog({ open, onOpenChange, value, onSave, variables }: {
    open: boolean
    onOpenChange: (open: boolean) => void
    value: RedisData
    onSave: (value: RedisData) => void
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

    const set = (changes: Partial<RedisData>) => {
        setForm((current) => ({ ...current, ...changes }))
        setErrors({})
    }
    const updateField = (id: string, patch: Partial<HashField>) => set({ fields: form.fields.map((item) => item.id === id ? { ...item, ...patch } : item) })

    // Choosing "Save fields" starts with one empty row, so the first thing to type is in front of the person.
    const chooseAction = (action: RedisAction) => {
        set({ action, ...(action === "hash_set" && form.fieldsFrom === "fields" && !form.fields.length ? { fields: [blankHashField(createId())] } : {}) })
    }

    // A chip goes into the box used last. A box that holds one variable takes the whole token.
    const insert = (token: string) => {
        const element = lastField.current()
        const name = element?.name ?? ""
        if (name === "fieldsVariable") return set({ fieldsVariable: token })
        if (TEXT_FIELDS.includes(name)) return set({ [name as TextField]: insertAtCursor(element, form[name as TextField], token) })
        const [kind, id, part] = name.split(":")
        if (kind === "field" && (part === "name" || part === "value")) {
            const target = form.fields.find((item) => item.id === id)
            if (target) return updateField(target.id, { [part]: insertAtCursor(element, target[part], token) })
        }
        if (form.action === "hash_set" && form.fieldsFrom === "variable") return set({ fieldsVariable: token })
        set({ key: form.key + token })
    }

    const save = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        const next = tidy(form)
        const problem = redisProblem(next)
        if (problem) {
            setForm(next)
            setErrors({ [problem.field]: problem.message })
            // The field is already on screen, so it can take focus straight away.
            event.currentTarget.querySelector<HTMLElement>(`[name="${CSS.escape(problem.field)}"]`)?.focus()
            return
        }
        onSave(next)
        onOpenChange(false)
    }

    const action = form.action
    const info = actionInfo(action)

    const expiry = (label: string, help: string, error?: string) => (
        <Field data-invalid={!!error}>
            <FieldLabel htmlFor="redis-expire">{label}<span className="text-xs font-normal text-muted-foreground">Optional</span></FieldLabel>
            <div className="flex gap-2">
                <Input
                    id="redis-expire"
                    name="expireAmount"
                    data-variables
                    value={form.expireAmount}
                    onChange={(event) => set({ expireAmount: event.target.value })}
                    placeholder={action === "expire" ? "empty removes the expiry" : "never"}
                    autoComplete="off"
                    spellCheck={false}
                    aria-invalid={!!error}
                    className="font-mono"
                />
                <Select value={form.expireUnit} onValueChange={(expireUnit) => set({ expireUnit: expireUnit as ExpiryUnit })}>
                    <SelectTrigger aria-label="Unit of time" className="w-32 shrink-0">
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                        {EXPIRY_UNITS.map((unit) => <SelectItem key={unit.value} value={unit.value}>{unit.label}</SelectItem>)}
                    </SelectContent>
                </Select>
            </div>
            {error ? <FieldError>{error}</FieldError> : <FieldDescription>{help}</FieldDescription>}
        </Field>
    )

    const sideChoice = (
        <div className="space-y-1.5">
            <p className="text-sm font-medium">Which end of the list</p>
            <Segmented
                value={form.side}
                onChange={(side) => set({ side })}
                options={[{ value: "start", label: "The start" }, { value: "end", label: "The end" }]}
                label="Which end of the list"
            />
            <p className="text-xs text-muted-foreground">
                {action === "list_push"
                    ? "Items are added after the last one at the end, or in front of the first one at the start. A list of items keeps the order you gave."
                    : "The first item is at the start. Taking from the start and adding at the end makes a queue."}
            </p>
        </div>
    )

    return (
        <NodeDialog
            open={open}
            onOpenChange={onOpenChange}
            icon="/logos/redis.svg"
            title="Redis"
            description="Saves and reads keys, counters, lists and fields in your Redis, or publishes a message."
            onSubmit={save}
            onFocusCapture={lastField.onFocusCapture}
            footer={<>Redis keeps text. Numbers, lists and objects are saved as text.</>}
            aside={(
                <div className="space-y-6 text-sm">
                    <div>
                        <AsideTitle>How it works</AsideTitle>
                        <ul className="list-disc space-y-2 pl-4 text-xs text-muted-foreground">
                            <li>It connects to your own Redis with the connection URL you saved under <span className="font-medium text-foreground">Credentials</span>. Upstash and Redis Cloud both have a free plan.</li>
                            <li>Keys, field names and values can use variables, like {"{{item.id}}"}. A value that is only one variable is saved as its text: a list or an object becomes JSON.</li>
                            <li>A variable with no value stops the step, so an empty value is never saved by accident.</li>
                            <li>Inside For each, one command runs per item.</li>
                        </ul>
                    </div>
                    <div>
                        <AsideTitle>Staying safe</AsideTitle>
                        <ul className="list-disc space-y-2 pl-4 text-xs text-muted-foreground">
                            <li>Only databases on the internet can be reached, never an address on your own network.</li>
                            <li>Adding to a counter or a list, taking from a list and publishing are never run twice: if Redis doesn&apos;t answer, the step stops instead of trying again.</li>
                            <li>Up to {MAX_ITEMS.toLocaleString()} keys, items or fields are brought back in one step.</li>
                        </ul>
                    </div>
                </div>
            )}
        >
            <Section title="Connection" description="The Redis database to use.">
                <CredentialSelect
                    type="REDIS"
                    enabled={open}
                    value={form.credentialId}
                    onChange={(credentialId) => set({ credentialId })}
                    error={errors.credentialId ? { message: errors.credentialId } : undefined}
                />
            </Section>

            <Section title="What to do">
                <Select value={action} onValueChange={(next) => chooseAction(next as RedisAction)}>
                    <SelectTrigger aria-label="What to do" className="w-full">
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                        {ACTION_GROUPS.map((group, index) => (
                            <SelectGroup key={group}>
                                {index > 0 && <SelectSeparator />}
                                <SelectLabel>{group}</SelectLabel>
                                {REDIS_ACTIONS.filter((item) => item.group === group).map((item) => (
                                    <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>
                                ))}
                            </SelectGroup>
                        ))}
                    </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">{info.description}</p>

                <VariableChips variables={variables} onInsert={insert} empty={<>Connect a trigger or another step before this one to use its values in a key or a value, like {"{{item.id}}"}.</>} />

                <Field data-invalid={!!errors.key}>
                    <FieldLabel htmlFor="redis-key">{info.keyLabel}<span className="text-xs font-normal text-muted-foreground">Required</span></FieldLabel>
                    {action === "delete"
                        ? (
                            <Textarea
                                id="redis-key"
                                name="key"
                                data-variables
                                rows={3}
                                value={form.key}
                                onChange={(event) => set({ key: event.target.value })}
                                placeholder={info.keyPlaceholder}
                                spellCheck={false}
                                aria-invalid={!!errors.key}
                                className="max-h-48 font-mono text-[13px]"
                            />
                        )
                        : (
                            <Input
                                id="redis-key"
                                name="key"
                                data-variables
                                value={form.key}
                                onChange={(event) => set({ key: event.target.value })}
                                placeholder={info.keyPlaceholder}
                                autoComplete="off"
                                spellCheck={false}
                                aria-invalid={!!errors.key}
                                className="font-mono"
                            />
                        )}
                    {errors.key
                        ? <FieldError>{errors.key}</FieldError>
                        : <FieldDescription>{info.keyHelp}{action === "delete" ? " A variable that holds a list of keys deletes all of them." : ""}</FieldDescription>}
                </Field>

                {usesValue(action) && (
                    <Field data-invalid={!!errors.value}>
                        <FieldLabel htmlFor="redis-value">{action === "publish" ? "Message" : action === "list_push" ? "Item" : "Value"}<span className="text-xs font-normal text-muted-foreground">Required</span></FieldLabel>
                        <Textarea
                            id="redis-value"
                            name="value"
                            data-variables
                            rows={4}
                            value={form.value}
                            onChange={(event) => set({ value: event.target.value })}
                            placeholder={action === "publish" ? "New order {{order.id}}" : action === "list_push" ? "{{item.email}}" : "{{aiPost}}"}
                            spellCheck={false}
                            aria-invalid={!!errors.value}
                            className="max-h-72 font-mono text-[13px]"
                        />
                        {errors.value
                            ? <FieldError>{errors.value}</FieldError>
                            : (
                                <FieldDescription>
                                    {action === "list_push"
                                        ? "One item. A variable that holds a list adds every item in it."
                                        : action === "publish"
                                            ? "Sent to everyone listening on the channel right now. Nothing is kept."
                                            : "Up to 1 MB of text."}
                                </FieldDescription>
                            )}
                    </Field>
                )}

                {action === "increment" && (
                    <Field data-invalid={!!errors.by}>
                        <FieldLabel htmlFor="redis-by">Add</FieldLabel>
                        <Input
                            id="redis-by"
                            name="by"
                            data-variables
                            value={form.by}
                            onChange={(event) => set({ by: event.target.value })}
                            placeholder="1"
                            autoComplete="off"
                            spellCheck={false}
                            aria-invalid={!!errors.by}
                            className="font-mono"
                        />
                        {errors.by ? <FieldError>{errors.by}</FieldError> : <FieldDescription>A whole number. Use a negative one, like -1, to count down.</FieldDescription>}
                    </Field>
                )}

                {usesExpiry(action) && expiry(
                    action === "expire" ? "Expires after" : action === "increment" ? "Counter expires after" : "Key expires after",
                    action === "expire"
                        ? "Leave it empty to make the key stay for good."
                        : action === "increment"
                            ? "Starts when the counter is first made, so it can count something per hour or per day. Empty means never."
                            : "Replaces any expiry the key has. Empty means it stays.",
                    errors.expireAmount,
                )}

                {action === "set" && (
                    <ToggleRow checked={form.onlyIfMissing} onChange={(onlyIfMissing) => set({ onlyIfMissing })} title="Only if the key isn't there yet">
                        A key that already exists is left alone, and the result says it was not saved. Handy for locks and for doing something once.
                    </ToggleRow>
                )}

                {usesSide(action) && sideChoice}

                {action === "list_read" && (
                    <div className="space-y-3">
                        <div className="grid gap-3 sm:grid-cols-3">
                            <Field data-invalid={!!errors.start}>
                                <FieldLabel htmlFor="redis-start">From position</FieldLabel>
                                <Input id="redis-start" name="start" data-variables value={form.start} onChange={(event) => set({ start: event.target.value })} placeholder="0" autoComplete="off" spellCheck={false} aria-invalid={!!errors.start} className="font-mono" />
                                {errors.start && <FieldError>{errors.start}</FieldError>}
                            </Field>
                            <Field data-invalid={!!errors.stop}>
                                <FieldLabel htmlFor="redis-stop">To position</FieldLabel>
                                <Input id="redis-stop" name="stop" data-variables value={form.stop} onChange={(event) => set({ stop: event.target.value })} placeholder="-1" autoComplete="off" spellCheck={false} aria-invalid={!!errors.stop} className="font-mono" />
                                {errors.stop && <FieldError>{errors.stop}</FieldError>}
                            </Field>
                            <Field data-invalid={!!errors.max}>
                                <FieldLabel htmlFor="redis-max">Bring back at most</FieldLabel>
                                <Input id="redis-max" name="max" data-variables value={form.max} onChange={(event) => set({ max: event.target.value })} placeholder={String(DEFAULT_MAX)} autoComplete="off" spellCheck={false} aria-invalid={!!errors.max} className="font-mono" />
                                {errors.max && <FieldError>{errors.max}</FieldError>}
                            </Field>
                        </div>
                        <p className="text-xs text-muted-foreground">0 is the first item and -1 the last, so 0 to -1 is the whole list. At most {MAX_ITEMS.toLocaleString()} items come back; the result says when there were more.</p>
                    </div>
                )}

                {action === "keys" && (
                    <Field data-invalid={!!errors.max}>
                        <FieldLabel htmlFor="redis-max-keys">Bring back at most</FieldLabel>
                        <Input id="redis-max-keys" name="max" data-variables value={form.max} onChange={(event) => set({ max: event.target.value })} placeholder={String(DEFAULT_MAX)} autoComplete="off" spellCheck={false} aria-invalid={!!errors.max} className="font-mono" />
                        {errors.max
                            ? <FieldError>{errors.max}</FieldError>
                            : <FieldDescription>Up to {MAX_ITEMS.toLocaleString()}. The search goes through the keys a little at a time, so it never holds the database up.</FieldDescription>}
                    </Field>
                )}

                {action === "hash_get" && (
                    <Field data-invalid={!!errors.fieldNames}>
                        <FieldLabel htmlFor="redis-field-names">Fields to read<span className="text-xs font-normal text-muted-foreground">Optional</span></FieldLabel>
                        <Textarea
                            id="redis-field-names"
                            name="fieldNames"
                            data-variables
                            rows={3}
                            value={form.fieldNames}
                            onChange={(event) => set({ fieldNames: event.target.value })}
                            placeholder={"name\nemail"}
                            spellCheck={false}
                            aria-invalid={!!errors.fieldNames}
                            className="max-h-48 font-mono text-[13px]"
                        />
                        {errors.fieldNames
                            ? <FieldError>{errors.fieldNames}</FieldError>
                            : <FieldDescription>One per line. Leave it empty to read every field (up to 2,000).</FieldDescription>}
                    </Field>
                )}
            </Section>

            {action === "hash_set" && (
                <Section
                    title="Fields to save"
                    description="Each field has a name and a value. A field that is already there is replaced."
                    action={form.fieldsFrom === "fields" ? <span className="text-xs text-muted-foreground tabular-nums">{form.fields.length} of {MAX_HASH_FIELDS}</span> : undefined}
                >
                    <Segmented
                        value={form.fieldsFrom}
                        onChange={(fieldsFrom) => set({ fieldsFrom })}
                        options={[{ value: "fields", label: "Type the fields" }, { value: "variable", label: "Use a variable" }]}
                        label="Where the fields come from"
                    />
                    {form.fieldsFrom === "variable"
                        ? (
                            <Field data-invalid={!!errors.fieldsVariable}>
                                <FieldLabel htmlFor="redis-fields-variable">Variable<span className="text-xs font-normal text-muted-foreground">Required</span></FieldLabel>
                                <Input
                                    id="redis-fields-variable"
                                    name="fieldsVariable"
                                    data-variables
                                    value={form.fieldsVariable}
                                    onChange={(event) => set({ fieldsVariable: event.target.value })}
                                    placeholder="{{item}}"
                                    autoComplete="off"
                                    spellCheck={false}
                                    aria-invalid={!!errors.fieldsVariable}
                                    className="font-mono"
                                />
                                {errors.fieldsVariable
                                    ? <FieldError>{errors.fieldsVariable}</FieldError>
                                    : <FieldDescription>A variable that holds an object, like a row. Each of its fields is saved under its own name.</FieldDescription>}
                            </Field>
                        )
                        : (
                            <>
                                {form.fields.length > 0 && (
                                    <ul className="space-y-2.5">
                                        {form.fields.map((field, index) => {
                                            const nameError = errors[hashField(field.id, "name")]
                                            const valueError = errors[hashField(field.id, "value")]
                                            return (
                                                <li key={field.id} className={cn("flex items-start gap-2 rounded-xl border bg-background p-3", (nameError || valueError) && "border-destructive/40")}>
                                                    <div className="min-w-0 flex-1 space-y-2">
                                                        <Input
                                                            name={hashField(field.id, "name")}
                                                            data-variables
                                                            aria-label={`Field ${index + 1}: name`}
                                                            aria-invalid={!!nameError}
                                                            placeholder="name"
                                                            value={field.name}
                                                            onChange={(event) => updateField(field.id, { name: event.target.value })}
                                                            spellCheck={false}
                                                            autoComplete="off"
                                                            className="font-mono text-[13px]"
                                                        />
                                                        <Textarea
                                                            name={hashField(field.id, "value")}
                                                            data-variables
                                                            rows={1}
                                                            aria-label={`Field ${index + 1}: value`}
                                                            aria-invalid={!!valueError}
                                                            placeholder="Text, or a {{variable}}"
                                                            value={field.value}
                                                            onChange={(event) => updateField(field.id, { value: event.target.value })}
                                                            spellCheck={false}
                                                            className="max-h-40 min-h-9 py-1.5 font-mono text-[13px]"
                                                        />
                                                        {(nameError || valueError) && <p className="text-xs text-destructive">{nameError ?? valueError}</p>}
                                                    </div>
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="icon"
                                                        className="size-8 shrink-0 text-muted-foreground hover:text-destructive"
                                                        aria-label={`Remove field ${index + 1}`}
                                                        title="Remove this field"
                                                        onClick={() => set({ fields: form.fields.filter((item) => item.id !== field.id) })}
                                                    >
                                                        <Trash2Icon className="size-4" />
                                                    </Button>
                                                </li>
                                            )
                                        })}
                                    </ul>
                                )}
                                {errors.fields && <p className="text-xs text-destructive">{errors.fields}</p>}
                                <Button type="button" variant="outline" size="sm" onClick={() => set({ fields: [...form.fields, blankHashField(createId())] })} disabled={form.fields.length >= MAX_HASH_FIELDS}>
                                    <PlusIcon className="size-4" />Add a field
                                </Button>
                            </>
                        )}
                </Section>
            )}

            {action === "increment" && (
                <Note tone="muted">The counter is made at 0 when it isn&apos;t there yet, then the number is added. The result says whether this call made it.</Note>
            )}

            <ResultVariable
                id="redis-variable"
                value={form.variableName}
                onChange={(variableName) => set({ variableName })}
                error={errors.variableName}
                fallback="redis"
                outputs={redisFields(action)}
            />
        </NodeDialog>
    )
}
