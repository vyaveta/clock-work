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
import { ChoiceCards, ResultVariable, Section, Segmented, ToggleRow, VariableChips, insertAtCursor, useLastTextField } from "../shared/fields"
import { AsideTitle, NodeDialog } from "../shared/node-dialog"
import {
    DEFAULT_QUERY_LIMIT, DEFAULT_SEARCH_LIMIT, MAX_FILTERS, MAX_PROPERTIES, MAX_QUERY_LIMIT, MAX_SEARCH_LIMIT, NOTION_ACTIONS, NOTION_OPERATORS,
    blankFilter, blankRow, filterField, notionFields, notionProblem, operatorInfo, rowField, usesDatabase, usesPage, usesProperties,
    type NotionData, type NotionFilter, type NotionOperator, type NotionRow,
} from "./config"

/** Errors keyed by the name of the input they belong to. */
type Errors = Record<string, string>

type TextField = "database" | "page" | "title" | "content" | "query" | "limit"
const TEXT_FIELDS: readonly string[] = ["database", "page", "title", "content", "query", "limit"]

/** Drops the rows nothing was typed in, and trims what is kept: what is saved is what is checked. */
function tidy(form: NotionData): NotionData {
    return {
        ...form,
        database: form.database.trim(),
        dataSource: form.dataSource.trim(),
        page: form.page.trim(),
        sortBy: form.sortBy.trim(),
        limit: form.limit.trim(),
        properties: form.properties.filter((row) => row.name.trim() || row.value.trim()).map((row) => ({ ...row, name: row.name.trim() })),
        filters: form.filters.filter((filter) => filter.property.trim() || filter.value.trim()).map((filter) => ({ ...filter, property: filter.property.trim() })),
    }
}

const Tag = ({ children }: { children: string }) => <span className="text-xs font-normal text-muted-foreground">{children}</span>

export function NotionDialog({ open, onOpenChange, value, onSave, variables }: {
    open: boolean
    onOpenChange: (open: boolean) => void
    value: NotionData
    onSave: (value: NotionData) => void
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

    const set = (changes: Partial<NotionData>) => {
        setForm((current) => ({ ...current, ...changes }))
        setErrors({})
    }
    const updateRow = (id: string, patch: Partial<NotionRow>) => set({ properties: form.properties.map((item) => item.id === id ? { ...item, ...patch } : item) })
    const updateFilter = (id: string, patch: Partial<NotionFilter>) => set({ filters: form.filters.map((item) => item.id === id ? { ...item, ...patch } : item) })

    // A chip goes into the box used last.
    const insert = (token: string) => {
        const element = lastField.current()
        const name = element?.name ?? ""
        if (TEXT_FIELDS.includes(name)) return set({ [name as TextField]: insertAtCursor(element, form[name as TextField], token) })
        const [kind, id, part] = name.split(":")
        if (kind === "row" && part === "value") {
            const row = form.properties.find((item) => item.id === id)
            if (row) return updateRow(row.id, { value: insertAtCursor(element, row.value, token) })
        }
        if (kind === "filter" && part === "value") {
            const filter = form.filters.find((item) => item.id === id)
            if (filter) return updateFilter(filter.id, { value: insertAtCursor(element, filter.value, token) })
        }
        // No box was used yet, so the action's main one takes it. A link box only when empty: adding to a link breaks it.
        if (form.action === "query_database") return form.database ? undefined : set({ database: token })
        if (form.action === "get_page") return form.page ? undefined : set({ page: token })
        const box: TextField = form.action === "append_text" ? "content" : form.action === "search" ? "query" : "title"
        set({ [box]: form[box] + token })
    }

    const save = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        const next = tidy(form)
        const problem = notionProblem(next)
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
    const writesText = action === "create_page" || action === "append_text"

    const reference = (kind: "database" | "page") => (
        <Field data-invalid={!!errors[kind]}>
            <FieldLabel htmlFor={`notion-${kind}`}>{kind === "database" ? "Database" : action === "create_page" ? "Inside which page" : "Page"}<Tag>Required</Tag></FieldLabel>
            <Input
                id={`notion-${kind}`}
                name={kind}
                data-variables
                value={form[kind]}
                onChange={(event) => set({ [kind]: event.target.value })}
                placeholder={kind === "database" ? "https://www.notion.so/…?v=…" : "https://www.notion.so/My-page-…"}
                autoComplete="off"
                spellCheck={false}
                aria-invalid={!!errors[kind]}
                className="font-mono"
            />
            {errors[kind]
                ? <FieldError>{errors[kind]}</FieldError>
                : (
                    <FieldDescription>
                        {kind === "database"
                            ? "Its link (in Notion: ••• → Copy link) or its ID. Add your integration to it first."
                            : `Its link (in Notion: ••• → Copy link) or ID, or a variable like {{notion.id}}.`}
                    </FieldDescription>
                )}
        </Field>
    )

    const limit = (fallback: number, max: number) => (
        <Field data-invalid={!!errors.limit}>
            <FieldLabel htmlFor="notion-limit">Bring back at most<Tag>Optional</Tag></FieldLabel>
            <Input
                id="notion-limit"
                name="limit"
                data-variables
                value={form.limit}
                onChange={(event) => set({ limit: event.target.value })}
                placeholder={String(fallback)}
                autoComplete="off"
                spellCheck={false}
                aria-invalid={!!errors.limit}
                className="font-mono"
            />
            {errors.limit ? <FieldError>{errors.limit}</FieldError> : <FieldDescription>Up to {max}. The result says when there were more.</FieldDescription>}
        </Field>
    )

    return (
        <NodeDialog
            open={open}
            onOpenChange={onOpenChange}
            icon="/logos/notion.svg"
            title="Notion"
            description="Adds, reads, changes and finds pages and database items in your Notion workspace."
            onSubmit={save}
            onFocusCapture={lastField.onFocusCapture}
            footer={<>Uses your Notion integration token and Notion&apos;s own API.</>}
            aside={(
                <div className="space-y-6 text-sm">
                    <div>
                        <AsideTitle>How it works</AsideTitle>
                        <ul className="list-disc space-y-2 pl-4 text-xs text-muted-foreground">
                            <li>It uses your own Notion integration token, saved under <span className="font-medium text-foreground">Credentials</span>.</li>
                            <li>The integration only sees what you share with it: open the page or database in Notion, choose <span className="font-medium text-foreground">••• → Connections</span> and add it. Pages inside are included.</li>
                            <li>Text and values can use variables, like {"{{item.title}}"}. Later steps can use what comes back.</li>
                            <li>Inside For each, it runs once per item.</li>
                        </ul>
                    </div>
                    <div>
                        <AsideTitle>Staying safe</AsideTitle>
                        <ul className="list-disc space-y-2 pl-4 text-xs text-muted-foreground">
                            <li>A change is sent once. If Notion doesn&apos;t answer, the step stops instead of sending it again.</li>
                            <li>Requests are spaced out to stay within Notion&apos;s limit of about 3 a second, and the step waits when Notion asks it to.</li>
                            <li>A filter whose variable is empty stops the step, so it never matches more than you meant.</li>
                        </ul>
                    </div>
                </div>
            )}
        >
            <Section title="Connection" description="The Notion integration to use.">
                <CredentialSelect
                    type="NOTION"
                    enabled={open}
                    value={form.credentialId}
                    onChange={(credentialId) => set({ credentialId })}
                    error={errors.credentialId ? { message: errors.credentialId } : undefined}
                />
            </Section>

            <Section title="What to do">
                <ChoiceCards label="What to do" value={action} onChange={(next) => set({ action: next })} options={NOTION_ACTIONS} />
            </Section>

            <Section title={action === "search" ? "Search" : action === "query_database" ? "Database" : "Page"}>
                <VariableChips variables={variables} onInsert={insert} empty={<>Connect a trigger or another step before this one to use its values here, like {"{{item.title}}"}.</>} />

                {action === "create_page" && (
                    <div className="space-y-1.5">
                        <p className="text-sm font-medium">Where it goes</p>
                        <Segmented
                            value={form.parentType}
                            onChange={(parentType) => set({ parentType })}
                            options={[{ value: "database", label: "In a database" }, { value: "page", label: "Inside a page" }]}
                            label="Where it goes"
                        />
                    </div>
                )}

                {usesDatabase(form) && (
                    <>
                        {reference("database")}
                        <Field>
                            <FieldLabel htmlFor="notion-data-source">Data source<Tag>Optional</Tag></FieldLabel>
                            <Input
                                id="notion-data-source"
                                name="dataSource"
                                value={form.dataSource}
                                onChange={(event) => set({ dataSource: event.target.value })}
                                placeholder="Leave empty unless the database has several"
                                autoComplete="off"
                                spellCheck={false}
                            />
                            <FieldDescription>A database can keep its items in more than one data source. Then give the name of the one to use.</FieldDescription>
                        </Field>
                    </>
                )}

                {usesPage(form) && reference("page")}

                {(action === "create_page" || action === "update_page") && (
                    <Field data-invalid={!!errors.title}>
                        <FieldLabel htmlFor="notion-title">{action === "update_page" ? "New title" : "Title"}<Tag>{action === "create_page" ? "Required" : "Optional"}</Tag></FieldLabel>
                        <Input
                            id="notion-title"
                            name="title"
                            data-variables
                            value={form.title}
                            onChange={(event) => set({ title: event.target.value })}
                            placeholder={action === "create_page" ? "Order {{order.id}}" : ""}
                            autoComplete="off"
                            aria-invalid={!!errors.title}
                        />
                        {errors.title
                            ? <FieldError>{errors.title}</FieldError>
                            : <FieldDescription>{action === "update_page" ? "Leave it empty to keep the title." : "The name of the new page."}</FieldDescription>}
                    </Field>
                )}

                {writesText && (
                    <Field data-invalid={!!errors.content}>
                        <FieldLabel htmlFor="notion-content">{action === "append_text" ? "Text to add" : "Text of the page"}<Tag>{action === "append_text" ? "Required" : "Optional"}</Tag></FieldLabel>
                        <Textarea
                            id="notion-content"
                            name="content"
                            data-variables
                            rows={6}
                            value={form.content}
                            onChange={(event) => set({ content: event.target.value })}
                            placeholder={"## Notes\n\n- {{item.title}}"}
                            spellCheck={false}
                            aria-invalid={!!errors.content}
                            className="max-h-72 font-mono text-[13px]"
                        />
                        {errors.content
                            ? <FieldError>{errors.content}</FieldError>
                            : <FieldDescription>Written as Markdown: headings, lists, links and so on. Leave a blank line between paragraphs.</FieldDescription>}
                    </Field>
                )}

                {action === "append_text" && (
                    <div className="space-y-1.5">
                        <p className="text-sm font-medium">Where on the page</p>
                        <Segmented
                            value={form.position}
                            onChange={(position) => set({ position })}
                            options={[{ value: "end", label: "At the end" }, { value: "start", label: "At the start" }]}
                            label="Where on the page"
                        />
                    </div>
                )}

                {action === "get_page" && (
                    <ToggleRow checked={form.includeContent} onChange={(includeContent) => set({ includeContent })} title="Read the page's text too">
                        The text comes back as Markdown in content. Turn it off when only the properties are needed.
                    </ToggleRow>
                )}

                {action === "search" && (
                    <>
                        <Field>
                            <FieldLabel htmlFor="notion-query">Words in the title<Tag>Optional</Tag></FieldLabel>
                            <Input
                                id="notion-query"
                                name="query"
                                data-variables
                                value={form.query}
                                onChange={(event) => set({ query: event.target.value })}
                                placeholder="Leave empty to list everything shared"
                                autoComplete="off"
                            />
                            <FieldDescription>Only pages and databases the integration was added to are found. One shared a moment ago may not show up yet.</FieldDescription>
                        </Field>
                        <div className="flex flex-wrap gap-4">
                            <div className="space-y-1.5">
                                <p className="text-sm font-medium">Find</p>
                                <Segmented
                                    value={form.searchFor}
                                    onChange={(searchFor) => set({ searchFor })}
                                    options={[{ value: "all", label: "Both" }, { value: "page", label: "Pages" }, { value: "database", label: "Databases" }]}
                                    label="What to find"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <p className="text-sm font-medium">Order</p>
                                <Segmented
                                    value={form.searchSort}
                                    onChange={(searchSort) => set({ searchSort })}
                                    options={[{ value: "relevance", label: "Best match" }, { value: "recent", label: "Last edited" }]}
                                    label="Order of the results"
                                />
                            </div>
                        </div>
                        {limit(DEFAULT_SEARCH_LIMIT, MAX_SEARCH_LIMIT)}
                    </>
                )}
            </Section>

            {usesProperties(form) && (
                <Section
                    title="Properties"
                    description={`${action === "update_page" ? "The properties to change" : "The properties to set on the new item"}, named as the database shows them.`}
                    action={<span className="text-xs text-muted-foreground tabular-nums">{form.properties.length} of {MAX_PROPERTIES}</span>}
                >
                    {form.properties.length > 0 && (
                        <ul className="space-y-2.5">
                            {form.properties.map((row, index) => {
                                const nameError = errors[rowField(row.id, "name")]
                                return (
                                    <li key={row.id} className={cn("flex items-start gap-2 rounded-xl border bg-background p-3", nameError && "border-destructive/40")}>
                                        <div className="min-w-0 flex-1 space-y-2">
                                            <Input
                                                name={rowField(row.id, "name")}
                                                aria-label={`Property ${index + 1}: name`}
                                                aria-invalid={!!nameError}
                                                placeholder="Name, like Status"
                                                value={row.name}
                                                onChange={(event) => updateRow(row.id, { name: event.target.value })}
                                                spellCheck={false}
                                                autoComplete="off"
                                            />
                                            <Textarea
                                                name={rowField(row.id, "value")}
                                                data-variables
                                                rows={1}
                                                aria-label={`Property ${index + 1}: value`}
                                                placeholder="Value, or a {{variable}}"
                                                value={row.value}
                                                onChange={(event) => updateRow(row.id, { value: event.target.value })}
                                                spellCheck={false}
                                                className="max-h-40 min-h-9 py-1.5 font-mono text-[13px]"
                                            />
                                            {nameError && <p className="text-xs text-destructive">{nameError}</p>}
                                        </div>
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon"
                                            className="size-8 shrink-0 text-muted-foreground hover:text-destructive"
                                            aria-label={`Remove property ${index + 1}`}
                                            title="Remove this property"
                                            onClick={() => set({ properties: form.properties.filter((item) => item.id !== row.id) })}
                                        >
                                            <Trash2Icon className="size-4" />
                                        </Button>
                                    </li>
                                )
                            })}
                        </ul>
                    )}
                    <Button type="button" variant="outline" size="sm" onClick={() => set({ properties: [...form.properties, blankRow(createId())] })} disabled={form.properties.length >= MAX_PROPERTIES}>
                        <PlusIcon className="size-4" />Add a property
                    </Button>
                    <p className="text-xs text-muted-foreground">
                        Dates look like 2026-12-31 or 2026-12-31T14:30, and a range is start/end. Several options or pages are separated by commas. A checkbox takes yes or no.{" "}
                        {action === "update_page" ? "An empty box clears the property. A variable with no value leaves it as it is." : "An empty value is left out."}
                    </p>
                </Section>
            )}

            {action === "query_database" && (
                <>
                    <Section
                        title="Filters"
                        description="Only the items that match come back. With no filter, every item does."
                        action={<span className="text-xs text-muted-foreground tabular-nums">{form.filters.length} of {MAX_FILTERS}</span>}
                    >
                        {form.filters.length > 1 && (
                            <Segmented
                                value={form.match}
                                onChange={(match) => set({ match })}
                                options={[{ value: "all", label: "Match all" }, { value: "any", label: "Match any" }]}
                                label="How the filters combine"
                            />
                        )}
                        {form.filters.length > 0 && (
                            <ul className="space-y-2.5">
                                {form.filters.map((filter, index) => {
                                    const propertyError = errors[filterField(filter.id, "property")]
                                    const valueError = errors[filterField(filter.id, "value")]
                                    return (
                                        <li key={filter.id} className={cn("flex items-start gap-2 rounded-xl border bg-background p-3", (propertyError || valueError) && "border-destructive/40")}>
                                            <div className="min-w-0 flex-1 space-y-2">
                                                <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_11rem]">
                                                    <Input
                                                        name={filterField(filter.id, "property")}
                                                        aria-label={`Filter ${index + 1}: property`}
                                                        aria-invalid={!!propertyError}
                                                        placeholder="Property, like Due"
                                                        value={filter.property}
                                                        onChange={(event) => updateFilter(filter.id, { property: event.target.value })}
                                                        spellCheck={false}
                                                        autoComplete="off"
                                                    />
                                                    <Select value={filter.operator} onValueChange={(operator) => updateFilter(filter.id, { operator: operator as NotionOperator })}>
                                                        <SelectTrigger aria-label={`Filter ${index + 1}: comparison`} className="w-full">
                                                            <SelectValue />
                                                        </SelectTrigger>
                                                        <SelectContent>
                                                            {NOTION_OPERATORS.map((operator) => <SelectItem key={operator.value} value={operator.value}>{operator.label}</SelectItem>)}
                                                        </SelectContent>
                                                    </Select>
                                                </div>
                                                {operatorInfo(filter.operator).needsValue && (
                                                    <Input
                                                        name={filterField(filter.id, "value")}
                                                        data-variables
                                                        aria-label={`Filter ${index + 1}: value`}
                                                        aria-invalid={!!valueError}
                                                        placeholder="Value, or a {{variable}}"
                                                        value={filter.value}
                                                        onChange={(event) => updateFilter(filter.id, { value: event.target.value })}
                                                        spellCheck={false}
                                                        autoComplete="off"
                                                        className="font-mono text-[13px]"
                                                    />
                                                )}
                                                {(propertyError || valueError) && <p className="text-xs text-destructive">{propertyError ?? valueError}</p>}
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
                        <Button type="button" variant="outline" size="sm" onClick={() => set({ filters: [...form.filters, blankFilter(createId())] })} disabled={form.filters.length >= MAX_FILTERS}>
                            <PlusIcon className="size-4" />Add a filter
                        </Button>
                        <p className="text-xs text-muted-foreground">Which comparisons work depends on the property&apos;s type. A date filter also takes today, tomorrow, yesterday or one week ago.</p>
                    </Section>

                    <Section title="Order and amount">
                        <div className="flex flex-wrap items-end gap-3">
                            <Field className="min-w-48 flex-1">
                                <FieldLabel htmlFor="notion-sort">Sort by<Tag>Optional</Tag></FieldLabel>
                                <Input
                                    id="notion-sort"
                                    name="sortBy"
                                    value={form.sortBy}
                                    onChange={(event) => set({ sortBy: event.target.value })}
                                    placeholder="A property, or last_edited_time"
                                    autoComplete="off"
                                    spellCheck={false}
                                />
                            </Field>
                            <Segmented
                                value={form.sortDirection}
                                onChange={(sortDirection) => set({ sortDirection })}
                                options={[{ value: "ascending", label: "Ascending" }, { value: "descending", label: "Descending" }]}
                                label="Sort direction"
                            />
                        </div>
                        {limit(DEFAULT_QUERY_LIMIT, MAX_QUERY_LIMIT)}
                    </Section>
                </>
            )}

            <ResultVariable
                id="notion-variable"
                value={form.variableName}
                onChange={(variableName) => set({ variableName })}
                error={errors.variableName}
                fallback="notion"
                outputs={notionFields(form)}
            />
        </NodeDialog>
    )
}
