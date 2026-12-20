"use client"

import { useState, type FormEvent } from "react"
import { createId } from "@paralleldrive/cuid2"
import { PlusIcon, Trash2Icon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { CredentialSelect } from "@/features/credentials/components/credential-select"
import { cn } from "@/lib/utils"
import type { VariableInfo } from "@/lib/workflow-variables"
import { ChoiceCards, Note, ResultVariable, Section, Segmented, ToggleRow, VariableChips, insertAtCursor, useLastTextField } from "../shared/fields"
import { AsideTitle, NodeDialog } from "../shared/node-dialog"
import {
    DEFAULT_LIMIT, FIELD_TYPES, FILTER_OPERATORS, MAX_FIELDS, MAX_FILTERS, MAX_ROWS, SUPABASE_ACTIONS, blankField, blankFilter, filterField, operatorInfo,
    supabaseFields, supabaseProblem, usesFilters, usesValues, valueField, writesRows,
    type FieldRow, type FieldType, type FilterOperator, type SupabaseAction, type SupabaseData, type SupabaseFilter,
} from "./config"

/** Errors keyed by the name of the input they belong to. */
type Errors = Record<string, string>

type Own = "valuesVariable" | "limit" | "offset"

const ACTION_OPTIONS = SUPABASE_ACTIONS.map(({ value, label, description }) => ({ value, label, description }))

/** What a row of text boxes is called in the sentence above it, per action. */
const VALUES_TITLE: Record<SupabaseAction, string> = {
    select: "", delete: "", insert: "What to save", update: "What to change", upsert: "What to save", rpc: "What to give the function",
}

/** Drops the rows nothing was typed in, and trims what is kept: what is saved is what is checked. */
function tidy(form: SupabaseData): SupabaseData {
    return {
        ...form,
        table: form.table.trim(),
        schema: form.schema.trim(),
        columns: form.columns.trim(),
        orderBy: form.orderBy.trim(),
        limit: form.limit.trim(),
        offset: form.offset.trim(),
        onConflict: form.onConflict.trim(),
        functionName: form.functionName.trim(),
        valuesVariable: form.valuesVariable.trim(),
        filters: form.filters
            .filter((filter) => filter.column.trim() || filter.value.trim())
            .map((filter) => ({ ...filter, column: filter.column.trim(), value: operatorInfo(filter.operator).needsValue ? filter.value.trim() : "" })),
        values: form.values
            .filter((row) => row.name.trim() || row.value.trim())
            .map((row) => ({ ...row, name: row.name.trim(), value: row.type === "null" ? "" : row.value })),
    }
}

export function SupabaseDialog({ open, onOpenChange, value, onSave, variables }: {
    open: boolean
    onOpenChange: (open: boolean) => void
    value: SupabaseData
    onSave: (value: SupabaseData) => void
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

    const set = (changes: Partial<SupabaseData>) => {
        setForm((current) => ({ ...current, ...changes }))
        setErrors({})
    }
    const updateFilter = (id: string, patch: Partial<SupabaseFilter>) => set({ filters: form.filters.map((item) => item.id === id ? { ...item, ...patch } : item) })
    const updateField = (id: string, patch: Partial<FieldRow>) => set({ values: form.values.map((item) => item.id === id ? { ...item, ...patch } : item) })

    // Choosing an action that needs rows to match or columns to save starts with one empty row, so the first thing to type is in front of the person.
    const chooseAction = (action: SupabaseAction) => {
        const changes: Partial<SupabaseData> = { action }
        if ((action === "update" || action === "delete") && !form.filters.length) changes.filters = [blankFilter(createId())]
        if ((action === "insert" || action === "update" || action === "upsert") && form.valuesFrom === "fields" && !form.values.length) changes.values = [blankField(createId())]
        set(changes)
    }

    // A chip goes into the value field used last. A single-variable field takes the whole token.
    const insert = (token: string) => {
        const element = lastField.current()
        const name = element?.name ?? ""
        if (name === "valuesVariable") return set({ valuesVariable: token })
        if (name === "limit" || name === "offset") return set({ [name as Own]: insertAtCursor(element, form[name as Own], token) })
        const [kind, id, part] = name.split(":")
        if (kind === "filter" && part === "value") {
            const target = form.filters.find((item) => item.id === id)
            if (target) return updateFilter(target.id, { value: insertAtCursor(element, target.value, token) })
        }
        if (kind === "value" && part === "value") {
            const target = form.values.find((item) => item.id === id)
            if (target) return updateField(target.id, { value: insertAtCursor(element, target.value, token) })
        }
        // Nothing to put it in yet: the variable field when that is how the rows are given, otherwise the last value box.
        if (usesValues(form.action) && form.valuesFrom === "variable") return set({ valuesVariable: token })
        const lastRow = form.values.at(-1)
        if (usesValues(form.action) && lastRow) return updateField(lastRow.id, { value: lastRow.value + token })
        const lastFilter = form.filters.at(-1)
        if (usesFilters(form.action) && lastFilter) updateFilter(lastFilter.id, { value: lastFilter.value + token })
    }

    const save = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        const next = tidy(form)
        const problem = supabaseProblem(next)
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
    const isFunction = action === "rpc"
    const filtered = usesFilters(action)
    const valued = usesValues(action)
    const many = action === "insert" || action === "upsert"
    const writes = writesRows(action)
    const needsFilter = action === "update" || action === "delete"

    return (
        <NodeDialog
            open={open}
            onOpenChange={onOpenChange}
            icon="/logos/supabase.svg"
            title="Supabase"
            description="Reads or changes rows in your Supabase tables, or runs one of your functions."
            onSubmit={save}
            onFocusCapture={lastField.onFocusCapture}
            footer={<>Supabase has a free plan. Free projects pause after a week without use.</>}
            aside={(
                <div className="space-y-6 text-sm">
                    <div>
                        <AsideTitle>How it works</AsideTitle>
                        <ul className="list-disc space-y-2 pl-4 text-xs text-muted-foreground">
                            <li>It talks to your own project. Save its address and a key under <span className="font-medium text-foreground">Credentials</span> first.</li>
                            <li>A table, column or function name is typed here, never filled in from the data. The values can use variables, like {"{{item.email}}"}.</li>
                            <li>A value that is only one variable keeps its type: a number stays a number, a list stays a list. A variable with no value is saved as empty (NULL).</li>
                            <li>Inside For each, one request is sent per item.</li>
                        </ul>
                    </div>
                    <div>
                        <AsideTitle>Which key</AsideTitle>
                        <p className="text-xs text-muted-foreground">
                            The <span className="font-medium text-foreground">service role</span> (or secret) key can read and write every table.
                            The <span className="font-medium text-foreground">anon</span> (or publishable) key only does what your row-level security rules allow, so a table with those rules on will look empty to it.
                        </p>
                    </div>
                    <div>
                        <AsideTitle>Staying safe</AsideTitle>
                        <ul className="list-disc space-y-2 pl-4 text-xs text-muted-foreground">
                            <li>Update and delete need a filter, and a filter whose variable is empty stops the step, so a missing value can&apos;t change every row.</li>
                            <li>Adding rows is never sent twice: if Supabase doesn&apos;t answer, the step stops instead of trying again.</li>
                            <li>Up to {MAX_ROWS.toLocaleString()} rows are read or saved in one step.</li>
                        </ul>
                    </div>
                </div>
            )}
        >
            <Section title="Project" description="The Supabase project and key to use.">
                <CredentialSelect
                    type="SUPABASE"
                    enabled={open}
                    value={form.credentialId}
                    onChange={(credentialId) => set({ credentialId })}
                    error={errors.credentialId ? { message: errors.credentialId } : undefined}
                />
            </Section>

            <Section title="What to do">
                <ChoiceCards value={action} onChange={chooseAction} options={ACTION_OPTIONS} label="What to do" columns={2} />

                <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_10rem]">
                    {isFunction
                        ? (
                            <Field data-invalid={!!errors.functionName}>
                                <FieldLabel htmlFor="supabase-function">Function<span className="text-xs font-normal text-muted-foreground">Required</span></FieldLabel>
                                <Input
                                    id="supabase-function"
                                    name="functionName"
                                    value={form.functionName}
                                    onChange={(event) => set({ functionName: event.target.value })}
                                    placeholder="match_jobs"
                                    autoComplete="off"
                                    spellCheck={false}
                                    aria-invalid={!!errors.functionName}
                                    className="font-mono"
                                />
                                {errors.functionName
                                    ? <FieldError>{errors.functionName}</FieldError>
                                    : <FieldDescription>The name of a function in your database. Supabase calls these RPCs.</FieldDescription>}
                            </Field>
                        )
                        : (
                            <Field data-invalid={!!errors.table}>
                                <FieldLabel htmlFor="supabase-table">Table<span className="text-xs font-normal text-muted-foreground">Required</span></FieldLabel>
                                <Input
                                    id="supabase-table"
                                    name="table"
                                    value={form.table}
                                    onChange={(event) => set({ table: event.target.value })}
                                    placeholder="job_posts"
                                    autoComplete="off"
                                    spellCheck={false}
                                    aria-invalid={!!errors.table}
                                    className="font-mono"
                                />
                                {errors.table
                                    ? <FieldError>{errors.table}</FieldError>
                                    : <FieldDescription>The table&apos;s name, as the Table Editor shows it.</FieldDescription>}
                            </Field>
                        )}
                    <Field data-invalid={!!errors.schema}>
                        <FieldLabel htmlFor="supabase-schema">Schema</FieldLabel>
                        <Input
                            id="supabase-schema"
                            name="schema"
                            value={form.schema}
                            onChange={(event) => set({ schema: event.target.value })}
                            placeholder="public"
                            autoComplete="off"
                            spellCheck={false}
                            aria-invalid={!!errors.schema}
                            className="font-mono"
                        />
                        {errors.schema ? <FieldError>{errors.schema}</FieldError> : <FieldDescription>Empty means public.</FieldDescription>}
                    </Field>
                </div>
            </Section>

            {filtered && (
                <Section
                    title={action === "select" ? "Filters" : "Which rows"}
                    description={action === "select" ? "Leave it empty to get every row, up to the limit." : "Only the rows that match every filter are changed."}
                    action={<span className="text-xs text-muted-foreground tabular-nums">{form.filters.length} of {MAX_FILTERS}</span>}
                >
                    <VariableChips variables={variables} onInsert={insert} empty={<>Connect a trigger or another step before this one to use its values in a filter, like {"{{item.email}}"}.</>} />
                    {form.filters.length > 0 && (
                        <ul className="space-y-2.5">
                            {form.filters.map((filter, index) => {
                                const columnError = errors[filterField(filter.id, "column")]
                                const valueError = errors[filterField(filter.id, "value")]
                                const info = operatorInfo(filter.operator)
                                return (
                                    <li key={filter.id} className={cn("flex items-start gap-2 rounded-xl border bg-background p-3", (columnError || valueError) && "border-destructive/40")}>
                                        <span className="mt-1.5 flex h-5 w-11 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-medium text-muted-foreground" aria-hidden>
                                            {index === 0 ? "where" : "and"}
                                        </span>
                                        <div className="min-w-0 flex-1 space-y-2">
                                            <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_11rem]">
                                                <Input
                                                    name={filterField(filter.id, "column")}
                                                    aria-label={`Filter ${index + 1}: column`}
                                                    aria-invalid={!!columnError}
                                                    placeholder="column, like status"
                                                    value={filter.column}
                                                    onChange={(event) => updateFilter(filter.id, { column: event.target.value })}
                                                    spellCheck={false}
                                                    autoComplete="off"
                                                    className="font-mono text-[13px]"
                                                />
                                                <Select value={filter.operator} onValueChange={(operator) => updateFilter(filter.id, { operator: operator as FilterOperator })}>
                                                    <SelectTrigger aria-label={`Filter ${index + 1}: how to compare`} className="w-full">
                                                        <SelectValue />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        {FILTER_OPERATORS.map((operator) => <SelectItem key={operator.value} value={operator.value}>{operator.label}</SelectItem>)}
                                                    </SelectContent>
                                                </Select>
                                            </div>
                                            {info.needsValue && (
                                                <Input
                                                    name={filterField(filter.id, "value")}
                                                    data-variables
                                                    aria-label={`Filter ${index + 1}: value`}
                                                    aria-invalid={!!valueError}
                                                    placeholder={filter.operator === "in" ? "open, new, {{statuses}}" : "A value, or a {{variable}}"}
                                                    value={filter.value}
                                                    onChange={(event) => updateFilter(filter.id, { value: event.target.value })}
                                                    spellCheck={false}
                                                    autoComplete="off"
                                                    className="font-mono text-[13px]"
                                                />
                                            )}
                                            {info.hint && <p className="text-xs text-muted-foreground">{info.hint}</p>}
                                            {(columnError || valueError) && <p className="text-xs text-destructive">{columnError ?? valueError}</p>}
                                        </div>
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon"
                                            className="size-8 shrink-0 text-muted-foreground hover:text-destructive"
                                            aria-label={`Remove filter ${index + 1}`}
                                            title="Remove this filter"
                                            onClick={() => set({ filters: form.filters.filter((item) => item.id !== filter.id) })}
                                        >
                                            <Trash2Icon className="size-4" />
                                        </Button>
                                    </li>
                                )
                            })}
                        </ul>
                    )}
                    {errors.filters && <p className="text-xs text-destructive">{errors.filters}</p>}
                    <Button type="button" variant="outline" size="sm" onClick={() => set({ filters: [...form.filters, blankFilter(createId())] })} disabled={form.filters.length >= MAX_FILTERS}>
                        <PlusIcon className="size-4" />Add a filter
                    </Button>
                    {needsFilter && !form.filters.length && !errors.filters && (
                        <Note tone="warning">{action === "update" ? "Update rows" : "Delete rows"} needs at least one filter, so it can&apos;t change every row by accident.</Note>
                    )}
                </Section>
            )}

            {action === "select" && (
                <Section title="What to get" description="Which columns, in what order, and how many rows.">
                    <Field data-invalid={!!errors.columns}>
                        <FieldLabel htmlFor="supabase-columns">Columns<span className="text-xs font-normal text-muted-foreground">Optional</span></FieldLabel>
                        <Input
                            id="supabase-columns"
                            name="columns"
                            value={form.columns}
                            onChange={(event) => set({ columns: event.target.value })}
                            placeholder="id, title, company"
                            autoComplete="off"
                            spellCheck={false}
                            aria-invalid={!!errors.columns}
                            className="font-mono"
                        />
                        {errors.columns ? <FieldError>{errors.columns}</FieldError> : <FieldDescription>Separate them with commas. Leave it empty for every column.</FieldDescription>}
                    </Field>
                    <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
                        <Field data-invalid={!!errors.orderBy}>
                            <FieldLabel htmlFor="supabase-order">Put in order by<span className="text-xs font-normal text-muted-foreground">Optional</span></FieldLabel>
                            <Input
                                id="supabase-order"
                                name="orderBy"
                                value={form.orderBy}
                                onChange={(event) => set({ orderBy: event.target.value })}
                                placeholder="created_at"
                                autoComplete="off"
                                spellCheck={false}
                                aria-invalid={!!errors.orderBy}
                                className="font-mono"
                            />
                            {errors.orderBy && <FieldError>{errors.orderBy}</FieldError>}
                        </Field>
                        <div className="space-y-1.5 sm:pt-[1.625rem]">
                            <Segmented
                                value={form.descending ? "desc" : "asc"}
                                onChange={(next) => set({ descending: next === "desc" })}
                                options={[{ value: "asc", label: "Oldest first" }, { value: "desc", label: "Newest first" }]}
                                label="Order"
                            />
                        </div>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                        <Field data-invalid={!!errors.limit}>
                            <FieldLabel htmlFor="supabase-limit">How many rows</FieldLabel>
                            <Input
                                id="supabase-limit"
                                name="limit"
                                data-variables
                                value={form.limit}
                                onChange={(event) => set({ limit: event.target.value })}
                                placeholder={String(DEFAULT_LIMIT)}
                                autoComplete="off"
                                spellCheck={false}
                                aria-invalid={!!errors.limit}
                                className="font-mono"
                            />
                            {errors.limit ? <FieldError>{errors.limit}</FieldError> : <FieldDescription>Up to {MAX_ROWS.toLocaleString()}. Empty means {DEFAULT_LIMIT}.</FieldDescription>}
                        </Field>
                        <Field data-invalid={!!errors.offset}>
                            <FieldLabel htmlFor="supabase-offset">Skip the first</FieldLabel>
                            <Input
                                id="supabase-offset"
                                name="offset"
                                data-variables
                                value={form.offset}
                                onChange={(event) => set({ offset: event.target.value })}
                                placeholder="0"
                                autoComplete="off"
                                spellCheck={false}
                                aria-invalid={!!errors.offset}
                                className="font-mono"
                            />
                            {errors.offset ? <FieldError>{errors.offset}</FieldError> : <FieldDescription>Rows to skip, to read the next page.</FieldDescription>}
                        </Field>
                    </div>
                </Section>
            )}

            {valued && (
                <Section
                    title={VALUES_TITLE[action]}
                    description={isFunction ? "The function's arguments, by name. A function with none can be left empty." : many ? "One row from columns you type, or a variable that holds a row or a whole list of rows." : "The columns to change, and their new values."}
                    action={form.valuesFrom === "fields" ? <span className="text-xs text-muted-foreground tabular-nums">{form.values.length} of {MAX_FIELDS}</span> : undefined}
                >
                    <Segmented
                        value={form.valuesFrom}
                        onChange={(valuesFrom) => set({ valuesFrom })}
                        options={[{ value: "fields", label: isFunction ? "Type the arguments" : "Type the columns" }, { value: "variable", label: "Use a variable" }]}
                        label="Where the values come from"
                    />
                    <VariableChips variables={variables} onInsert={insert} empty={<>Connect a trigger or another step before this one to use its values, like {"{{item.email}}"}.</>} />

                    {form.valuesFrom === "variable"
                        ? (
                            <Field data-invalid={!!errors.valuesVariable}>
                                <FieldLabel htmlFor="supabase-values-variable">Variable<span className="text-xs font-normal text-muted-foreground">Required</span></FieldLabel>
                                <Input
                                    id="supabase-values-variable"
                                    name="valuesVariable"
                                    data-variables
                                    value={form.valuesVariable}
                                    onChange={(event) => set({ valuesVariable: event.target.value })}
                                    placeholder={many ? "{{item}}  or  {{apify.items}}" : "{{item}}"}
                                    autoComplete="off"
                                    spellCheck={false}
                                    aria-invalid={!!errors.valuesVariable}
                                    className="font-mono"
                                />
                                {errors.valuesVariable
                                    ? <FieldError>{errors.valuesVariable}</FieldError>
                                    : (
                                        <FieldDescription>
                                            {isFunction ? "A variable that holds the arguments as fields." : many ? "A row, or a list of rows. Each field is saved in the column with the same name." : "A row. Each field is saved in the column with the same name."}
                                        </FieldDescription>
                                    )}
                            </Field>
                        )
                        : (
                            <>
                                {form.values.length > 0 && (
                                    <ul className="space-y-2.5">
                                        {form.values.map((row, index) => {
                                            const nameError = errors[valueField(row.id, "name")]
                                            const valueError = errors[valueField(row.id, "value")]
                                            const type = FIELD_TYPES.find((entry) => entry.value === row.type)
                                            return (
                                                <li key={row.id} className={cn("flex items-start gap-2 rounded-xl border bg-background p-3", (nameError || valueError) && "border-destructive/40")}>
                                                    <div className="min-w-0 flex-1 space-y-2">
                                                        <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_11rem]">
                                                            <Input
                                                                name={valueField(row.id, "name")}
                                                                aria-label={`${isFunction ? "Argument" : "Column"} ${index + 1}: name`}
                                                                aria-invalid={!!nameError}
                                                                placeholder={isFunction ? "argument, like job_id" : "column, like title"}
                                                                value={row.name}
                                                                onChange={(event) => updateField(row.id, { name: event.target.value })}
                                                                spellCheck={false}
                                                                autoComplete="off"
                                                                className="font-mono text-[13px]"
                                                            />
                                                            <Select value={row.type} onValueChange={(next) => updateField(row.id, { type: next as FieldType })}>
                                                                <SelectTrigger aria-label={`${isFunction ? "Argument" : "Column"} ${index + 1}: how to read the value`} className="w-full">
                                                                    <SelectValue />
                                                                </SelectTrigger>
                                                                <SelectContent>
                                                                    {FIELD_TYPES.map((entry) => <SelectItem key={entry.value} value={entry.value}>{entry.label}</SelectItem>)}
                                                                </SelectContent>
                                                            </Select>
                                                        </div>
                                                        {row.type !== "null" && (
                                                            <Textarea
                                                                name={valueField(row.id, "value")}
                                                                data-variables
                                                                rows={1}
                                                                aria-label={`${isFunction ? "Argument" : "Column"} ${index + 1}: value`}
                                                                aria-invalid={!!valueError}
                                                                placeholder="Text, or a {{variable}}"
                                                                value={row.value}
                                                                onChange={(event) => updateField(row.id, { value: event.target.value })}
                                                                spellCheck={false}
                                                                className="max-h-40 min-h-9 py-1.5 font-mono text-[13px]"
                                                            />
                                                        )}
                                                        {type && row.type !== "auto" && row.type !== "text" && <p className="text-xs text-muted-foreground">{type.hint}</p>}
                                                        {(nameError || valueError) && <p className="text-xs text-destructive">{nameError ?? valueError}</p>}
                                                    </div>
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="icon"
                                                        className="size-8 shrink-0 text-muted-foreground hover:text-destructive"
                                                        aria-label={`Remove ${isFunction ? "argument" : "column"} ${index + 1}`}
                                                        title={isFunction ? "Remove this argument" : "Remove this column"}
                                                        onClick={() => set({ values: form.values.filter((item) => item.id !== row.id) })}
                                                    >
                                                        <Trash2Icon className="size-4" />
                                                    </Button>
                                                </li>
                                            )
                                        })}
                                    </ul>
                                )}
                                {errors.values && <p className="text-xs text-destructive">{errors.values}</p>}
                                <Button type="button" variant="outline" size="sm" onClick={() => set({ values: [...form.values, blankField(createId())] })} disabled={form.values.length >= MAX_FIELDS}>
                                    <PlusIcon className="size-4" />{isFunction ? "Add an argument" : "Add a column"}
                                </Button>
                            </>
                        )}
                </Section>
            )}

            {action === "upsert" && (
                <Section title="If the row already exists" description="Supabase decides it is the same row by a column that can only hold one of each value.">
                    <Field data-invalid={!!errors.onConflict}>
                        <FieldLabel htmlFor="supabase-conflict">Match on<span className="text-xs font-normal text-muted-foreground">Optional</span></FieldLabel>
                        <Input
                            id="supabase-conflict"
                            name="onConflict"
                            value={form.onConflict}
                            onChange={(event) => set({ onConflict: event.target.value })}
                            placeholder="email"
                            autoComplete="off"
                            spellCheck={false}
                            aria-invalid={!!errors.onConflict}
                            className="font-mono"
                        />
                        {errors.onConflict
                            ? <FieldError>{errors.onConflict}</FieldError>
                            : <FieldDescription>The column (or columns, separated by commas). It needs a unique rule in Supabase. Empty means the table&apos;s primary key.</FieldDescription>}
                    </Field>
                    <Segmented
                        value={form.ifExists}
                        onChange={(ifExists) => set({ ifExists })}
                        options={[{ value: "update", label: "Update the row" }, { value: "skip", label: "Leave it as it is" }]}
                        label="If the row already exists"
                    />
                </Section>
            )}

            {writes && (
                <ToggleRow checked={form.returnRows} onChange={(returnRows) => set({ returnRows })} title="Get the saved rows back">
                    Later steps can use the rows Supabase saved, like their new id. It needs a key that may read the table: turn it off for a key that can only add rows.
                </ToggleRow>
            )}

            <ResultVariable
                id="supabase-variable"
                value={form.variableName}
                onChange={(variableName) => set({ variableName })}
                error={errors.variableName}
                fallback="supabase"
                outputs={supabaseFields(action)}
            />
        </NodeDialog>
    )
}
