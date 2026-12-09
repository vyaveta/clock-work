"use client"

import { useState, type FormEvent } from "react"
import { RepeatIcon, OctagonXIcon, SkipForwardIcon } from "lucide-react"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { ChoiceCards, CopyToken, Note, Section, VariableChips, insertAtCursor, useLastTextField, type Choice } from "@/features/executions/components/shared/fields"
import { AsideTitle, NodeDialog } from "@/features/executions/components/shared/node-dialog"
import type { VariableInfo } from "@/lib/workflow-variables"
import {
    MAX_ITEMS, WHOLE_VARIABLE, forEachErrors, typedItems,
    type ForEachData, type ForEachField, type ItemErrorMode,
} from "./config"

const FAILURE_CHOICES: Choice<ItemErrorMode>[] = [
    {
        value: "stop",
        label: "Stop the loop",
        icon: OctagonXIcon,
        badge: "Recommended",
        description: "Nothing more is sent after a failure and the run fails. Items already done stay done.",
    },
    {
        value: "continue",
        label: "Skip it and carry on",
        icon: SkipForwardIcon,
        description: "The failed item is noted and the loop moves on to the next one.",
    },
]

/** What the list setting will turn into, in a line under the field. */
function ListHint({ items }: { items: string }) {
    const text = items.trim()
    if (!text) return null
    const whole = WHOLE_VARIABLE.exec(text)
    if (whole) {
        return <p className="text-xs text-muted-foreground">Goes through the list held by <code className="rounded bg-muted px-1 font-mono">{whole[1]}</code> when the workflow runs.</p>
    }
    if (/\{\{[^}]+\}\}/.test(text)) {
        return <p className="text-xs text-muted-foreground">The variables are filled in, then the text is split into items at line breaks, commas and semicolons.</p>
    }
    const list = typedItems(text)
    const shown = list.slice(0, 4).map((item) => (typeof item === "string" ? item : JSON.stringify(item)))
    return (
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            <span className="font-medium text-foreground tabular-nums">{list.length.toLocaleString()} {list.length === 1 ? "item" : "items"}:</span>
            {shown.map((item, index) => (
                <span key={index} className="max-w-44 truncate rounded-md border bg-background px-1.5 py-0.5 font-mono text-[11px]">{item}</span>
            ))}
            {list.length > shown.length && <span>and {(list.length - shown.length).toLocaleString()} more</span>}
        </div>
    )
}

export function ForEachDialog({ open, onOpenChange, value, onSave, variables }: {
    open: boolean
    onOpenChange: (open: boolean) => void
    value: ForEachData
    onSave: (value: ForEachData) => void
    variables: VariableInfo[]
}) {
    const [items, setItems] = useState(value.items)
    const [itemName, setItemName] = useState(value.itemName)
    const [onItemError, setOnItemError] = useState<ItemErrorMode>(value.onItemError)
    const [limit, setLimit] = useState(value.limit === null ? "" : String(value.limit))
    const [errors, setErrors] = useState<Partial<Record<ForEachField, string>>>({})
    const lastField = useLastTextField()

    // Each opening starts from the saved settings.
    const [wasOpen, setWasOpen] = useState(open)
    if (open !== wasOpen) {
        setWasOpen(open)
        if (open) {
            setItems(value.items)
            setItemName(value.itemName)
            setOnItemError(value.onItemError)
            setLimit(value.limit === null ? "" : String(value.limit))
            setErrors({})
        }
    }

    const clear = (field: ForEachField) => setErrors((current) => ({ ...current, [field]: undefined }))

    // The variable goes where the cursor was in the list field, or else at its end.
    const insert = (token: string) => {
        setItems(insertAtCursor(lastField.current(), items, token))
        clear("items")
    }

    const name = itemName.trim()
    const shownName = name || "item"

    const save = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        const limitText = limit.trim()
        const next: ForEachData = {
            items: items.trim(),
            itemName: name,
            onItemError,
            limit: limitText ? Number(limitText) : null,
        }
        const found = forEachErrors(next)
        const first = (["items", "itemName", "limit"] as const).find((field) => found[field])
        if (first) {
            setErrors(found)
            // The field is already on screen, so it can take focus straight away.
            event.currentTarget.querySelector<HTMLElement>(`[name="${first}"]`)?.focus()
            return
        }
        onSave(next)
        onOpenChange(false)
    }

    const aside = (
        <div className="space-y-6 text-sm">
            <div>
                <AsideTitle>Three connections</AsideTitle>
                <ul className="space-y-2.5 text-xs text-muted-foreground">
                    <li className="flex gap-2">
                        <span className="mt-0.5 size-2.5 shrink-0 rounded-full bg-violet-500" />
                        <span>
                            <span className="font-medium text-foreground">Each item</span> (top output): the steps to repeat.
                            They run once for every item, one item after another, in the order of the list.
                        </span>
                    </li>
                    <li className="flex gap-2">
                        <span className="mt-0.5 size-2.5 shrink-0 rounded-full bg-emerald-500" />
                        <span>
                            <span className="font-medium text-foreground">Once complete</span> (bottom output): runs one time,
                            after the last item. It can report how it went with <code className="rounded bg-background px-1 font-mono">{"{{loop.total}}"}</code>,{" "}
                            <code className="rounded bg-background px-1 font-mono">{"{{loop.succeeded}}"}</code> and <code className="rounded bg-background px-1 font-mono">{"{{loop.failed}}"}</code>.
                        </span>
                    </li>
                    <li className="flex gap-2">
                        <span className="mt-0.5 size-2.5 shrink-0 rounded-full bg-red-500" />
                        <span>
                            <span className="font-medium text-foreground">On error</span> (red, at the bottom): runs if the loop can&apos;t
                            start, for example when the list is missing, or when it stops after an item failed.
                        </span>
                    </li>
                </ul>
            </div>
            <div>
                <AsideTitle>Good to know</AsideTitle>
                <ul className="list-disc space-y-1.5 pl-4 text-xs text-muted-foreground">
                    <li>Each item starts from what the loop received. Nothing one item makes carries over to the next.</li>
                    <li>Steps after <span className="text-foreground">Once complete</span> can&apos;t use <code className="rounded bg-background px-1 font-mono">{`{{${shownName}}}`}</code>. To keep something from every item, use <code className="rounded bg-background px-1 font-mono">{"{{json loop.results}}"}</code>.</li>
                    <li>Put a Delay inside the loop to space the items out, like emails sent a few minutes apart.</li>
                    <li>A run can use at most 1,000 steps, and every step inside the loop counts again for each item. When the list is too long for that, the loop stops and says so.</li>
                    <li>Only the first item shows live progress on the canvas. All items appear in the run history.</li>
                </ul>
            </div>
        </div>
    )

    const count = limit.trim() && Number.isInteger(Number(limit)) && Number(limit) > 0 ? Number(limit) : null

    return (
        <NodeDialog
            open={open}
            onOpenChange={onOpenChange}
            icon={RepeatIcon}
            title="For each item"
            description="Repeats the steps connected to “Each item” for every item in a list, then carries on from “Once complete”."
            onSubmit={save}
            onFocusCapture={lastField.onFocusCapture}
            aside={aside}
            footer={count ? <>Goes through the first {count.toLocaleString()} items only.</> : undefined}
        >
            <Section title="List to go through" description="Pick a list made by an earlier step, or type the items yourself.">
                <VariableChips
                    variables={variables}
                    onInsert={insert}
                    empty={<>Connect a Google Sheets, RSS Read or Webhook trigger node before this one to loop over what it returns, like {"{{sheet.rows}}"}. You can also type items.</>}
                />
                <Field data-invalid={!!errors.items}>
                    <FieldLabel htmlFor="for-each-items" className="sr-only">List to go through</FieldLabel>
                    <Textarea
                        id="for-each-items"
                        name="items"
                        data-variables
                        value={items}
                        onChange={(event) => {
                            setItems(event.target.value)
                            clear("items")
                        }}
                        aria-invalid={!!errors.items}
                        placeholder={"{{sheet.rows}}\n\nor type one item per line:\nada@example.com\ngrace@example.com"}
                        rows={5}
                        spellCheck={false}
                        autoComplete="off"
                        className="min-h-28 font-mono text-[13px]"
                        autoFocus
                    />
                    {errors.items
                        ? <FieldError>{errors.items}</FieldError>
                        : <ListHint items={items} />}
                </Field>
            </Section>

            <Section title="The current item" description="Steps inside the loop use this name to get the item they are working on.">
                <Field data-invalid={!!errors.itemName}>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                        <FieldLabel htmlFor="for-each-item-name" className="shrink-0">Call each item</FieldLabel>
                        <Input
                            id="for-each-item-name"
                            name="itemName"
                            value={itemName}
                            onChange={(event) => {
                                setItemName(event.target.value.replace(/\s/g, ""))
                                clear("itemName")
                            }}
                            aria-invalid={!!errors.itemName}
                            spellCheck={false}
                            autoComplete="off"
                            className="h-8 w-44 font-mono text-sm"
                        />
                    </div>
                    {errors.itemName && <FieldError>{errors.itemName}</FieldError>}
                </Field>
                <div className="space-y-1.5">
                    <p className="text-xs text-muted-foreground">
                        Inside the loop, use <CopyToken token={`{{${shownName}}}`} title="The current item" /> for the item.
                        When each item is a row, add the column name: <code className="rounded bg-muted px-1 font-mono">{`{{${shownName}.Email}}`}</code>.
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs text-muted-foreground">Also available:</span>
                        <CopyToken token="{{loop.number}}" title="Which item this is, 1 for the first" />
                        <CopyToken token="{{loop.total}}" title="How many items there are" />
                        <CopyToken token="{{loop.first}}" title="True for the first item" />
                        <CopyToken token="{{loop.last}}" title="True for the last item" />
                    </div>
                </div>
            </Section>

            <Section title="If an item fails" description="A step inside the loop can fail, for example when an email can't be sent.">
                <ChoiceCards
                    label="If an item fails"
                    value={onItemError}
                    onChange={setOnItemError}
                    options={FAILURE_CHOICES}
                />
                {onItemError === "continue" && (
                    <Note icon={RepeatIcon}>
                        After the loop, <code className="rounded bg-background px-1 font-mono">{"{{loop.failed}}"}</code> says how many items failed and{" "}
                        <code className="rounded bg-background px-1 font-mono">{"{{json loop.errors}}"}</code> says why. The run is still marked as successful.
                    </Note>
                )}
            </Section>

            <Section title="Try a few first" description="Optional. Handy before sending to a whole list.">
                <Field data-invalid={!!errors.limit}>
                    <div className="flex flex-wrap items-center gap-2">
                        <FieldLabel htmlFor="for-each-limit" className="shrink-0 font-normal">Only go through the first</FieldLabel>
                        <Input
                            id="for-each-limit"
                            name="limit"
                            type="number"
                            inputMode="numeric"
                            min={1}
                            max={MAX_ITEMS}
                            step={1}
                            value={limit}
                            onChange={(event) => {
                                setLimit(event.target.value)
                                clear("limit")
                            }}
                            aria-invalid={!!errors.limit}
                            placeholder="all"
                            className="h-8 w-24 tabular-nums"
                        />
                        <span className="text-sm">items</span>
                    </div>
                    {errors.limit
                        ? <FieldError>{errors.limit}</FieldError>
                        : <FieldDescription>Leave it empty to go through all of them, up to {MAX_ITEMS.toLocaleString()}.</FieldDescription>}
                </Field>
            </Section>
        </NodeDialog>
    )
}
