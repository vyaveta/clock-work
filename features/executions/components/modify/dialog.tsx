"use client"

import { useState, type FormEvent } from "react"
import { createId } from "@paralleldrive/cuid2"
import { ArrowDownIcon, ArrowUpIcon, PlusIcon, Trash2Icon, VariableIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { CopyToken, Section, VariableChips, insertAtCursor, useLastTextField } from "@/features/executions/components/shared/fields"
import { AsideTitle, NodeDialog } from "@/features/executions/components/shared/node-dialog"
import type { VariableInfo } from "@/lib/workflow-variables"
import { cn } from "@/lib/utils"
import {
    ACTION_GROUPS, MAX_CHANGES, VALUE_TYPES, actionInfo, blankChange, changeProblem, nameProblem,
    type ChangeField, type ModifyAction, type ModifyChange, type ModifyData, type ValueType,
} from "./config"

/** Errors keyed by input name: `${changeId}:${field}`. */
type Errors = Record<string, string>

const fieldName = (id: string, field: ChangeField) => `${id}:${field}`

const VALUE_PLACEHOLDER: Record<ModifyAction, string> = {
    set: "Text, or a {{variable}}",
    push: "The item to add, or a {{variable}}",
    append: "Text to add, or a {{variable}}",
    prepend: "Text to add, or a {{variable}}",
    replace: "Text to find",
    add: "A number, like 5, or a {{variable}}",
    subtract: "A number, like 5, or a {{variable}}",
    multiply: "A number, like 2, or a {{variable}}",
    divide: "A number, like 2, or a {{variable}}",
    upper: "",
    lower: "",
    trim: "",
    remove: "",
}

export function ModifyDialog({ open, onOpenChange, value, onSave, variables }: {
    open: boolean
    onOpenChange: (open: boolean) => void
    value: ModifyData
    onSave: (value: ModifyData) => void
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

    const replaceAll = (changes: ModifyChange[]) => {
        setForm({ changes })
        setErrors({})
    }
    const update = (id: string, patch: Partial<ModifyChange>) => {
        setForm((current) => ({ changes: current.changes.map((item) => item.id === id ? { ...item, ...patch } : item) }))
        setErrors({})
    }
    const add = () => replaceAll([...form.changes, blankChange(createId())])
    const remove = (id: string) => replaceAll(form.changes.filter((item) => item.id !== id))
    const move = (index: number, by: -1 | 1) => {
        const next = [...form.changes]
        next.splice(index + by, 0, next.splice(index, 1)[0])
        replaceAll(next)
    }

    // What a later step could use: what the steps before this one made, and what the changes above set here.
    const ownNames = [...new Set(form.changes.filter((item) => item.action !== "remove" && !nameProblem(item.name)).map((item) => item.name.trim()))]
    const chips: VariableInfo[] = [
        ...variables,
        ...ownNames
            .filter((path) => !variables.some((variable) => variable.path === path))
            .map((path) => ({ path, description: "Set in this step", nodeId: "", nodeLabel: "" })),
    ]
    // Whether a name is a variable that already exists at that point: one from a step before, or one a change above set.
    const exists = (name: string, index: number) => {
        const target = name.trim()
        const known = [
            ...variables.map((variable) => variable.path).filter((path) => !path.startsWith("json ")),
            ...form.changes.slice(0, index).filter((item) => item.action !== "remove" && !nameProblem(item.name)).map((item) => item.name.trim()),
        ]
        return known.some((path) => path === target || path.startsWith(`${target}.`) || target.startsWith(`${path}.`))
    }

    // A chip fills the field used last: a name takes the bare path, a value takes the {{variable}} at the cursor.
    const insert = (token: string) => {
        const element = lastField.current()
        const [id, field] = (element?.name ?? "").split(":") as [string, ChangeField | undefined]
        const target = form.changes.find((item) => item.id === id)
        if (target && element && field === "name") {
            if (!token.startsWith("{{json ")) update(target.id, { name: token.slice(2, -2).trim() })
            return
        }
        if (target && element && (field === "value" || field === "replaceWith")) {
            update(target.id, { [field]: insertAtCursor(element, target[field], token) })
            return
        }
        const first = form.changes.find((item) => actionInfo(item.action).operand !== "none")
        if (first) update(first.id, { value: first.value + token })
    }

    const save = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        const next: Errors = {}
        for (const item of form.changes) {
            const problem = changeProblem(item)
            if (problem) next[fieldName(item.id, problem.field)] = problem.message
        }
        const firstError = Object.keys(next)[0]
        if (firstError) {
            setErrors(next)
            // The field is already on screen, so it can take focus straight away.
            event.currentTarget.querySelector<HTMLElement>(`[name="${CSS.escape(firstError)}"]`)?.focus()
            return
        }
        // What an action doesn't use isn't kept, and numbers and typed values lose their stray spaces.
        onSave({
            changes: form.changes.map((item) => {
                const operand = actionInfo(item.action).operand
                const exact = operand === "text" || operand === "find" || (operand === "typed" && (item.type === "auto" || item.type === "text"))
                // "hidden" only explains an empty row in a shared copy; once the row has a value it has no use.
                const row = { ...item }
                delete row.hidden
                return {
                    ...row,
                    ...(item.hidden && !item.value.trim() && operand !== "none" ? { hidden: true } : {}),
                    name: item.name.trim(),
                    value: operand === "none" ? "" : exact ? item.value : item.value.trim(),
                    replaceWith: operand === "find" ? item.replaceWith : "",
                    type: operand === "typed" ? item.type : "auto",
                }
            }),
        })
        onOpenChange(false)
    }

    const count = form.changes.length
    const aside = (
        <div className="space-y-6 text-sm">
            <div>
                <AsideTitle>How it works</AsideTitle>
                <ul className="list-disc space-y-1.5 pl-4 text-xs text-muted-foreground">
                    <li>Changes run <span className="text-foreground">from the top down</span>. Each one can use what the ones above it set.</li>
                    <li>A new name <span className="text-foreground">adds</span> a variable. A name that already exists is <span className="text-foreground">changed</span>, like {"{{gemini}}"} or {"{{item.email}}"} (type <span className="font-mono text-foreground">item.email</span>).</li>
                    <li>The steps after this one get the new data. Nothing else is touched.</li>
                </ul>
            </div>
            <div>
                <AsideTitle>Values</AsideTitle>
                <ul className="list-disc space-y-1.5 pl-4 text-xs text-muted-foreground">
                    <li>A value that is only one variable, like {"{{row.Amount}}"}, <span className="text-foreground">keeps its type</span>: a number stays a number, a list stays a list. Anything else becomes text.</li>
                    <li>Choose Number, Yes / No or List or object to read a value that way instead.</li>
                    <li>A variable with no value fills in as empty text.</li>
                    <li>Numbers can be written 10, -2.5 or 1,200. Results are rounded, so 0.1 + 0.2 is 0.3.</li>
                </ul>
            </div>
            <div>
                <AsideTitle>When something can&apos;t be done</AsideTitle>
                <p className="text-xs text-muted-foreground">
                    The step fails and the run&apos;s history names the change, for example when text is added to a number
                    or a variable to change doesn&apos;t exist yet. Use <span className="text-foreground">Set to</span>{" "}first to create it.
                    The step&apos;s red On error output can carry on from there.
                </p>
            </div>
            <div>
                <AsideTitle>In a For each loop</AsideTitle>
                <p className="text-xs text-muted-foreground">
                    Changes last for that item only. The next item starts again from the data the loop received.
                    After the loop, {"{{json loop.results}}"} holds what each item set.
                </p>
            </div>
        </div>
    )

    return (
        <NodeDialog
            open={open}
            onOpenChange={onOpenChange}
            icon={VariableIcon}
            title="Modify"
            description="Adds variables or changes the ones you have. The steps after this one use the new values."
            onSubmit={save}
            onFocusCapture={lastField.onFocusCapture}
            aside={aside}
            footer={count > 1 ? "Changes run from the top down" : undefined}
        >
            <Section
                title="Changes"
                description="Which variable, what to do with it, and the value."
                action={<span className="text-xs text-muted-foreground tabular-nums">{count} of {MAX_CHANGES}</span>}
            >
                <VariableChips
                    variables={chips}
                    onInsert={insert}
                    empty={<>Connect a trigger or another step before this one to use its values, like {"{{jobSearch.total}}"}. You can also type text.</>}
                />

                <ol className="space-y-2.5">
                    {form.changes.map((item, index) => {
                        const info = actionInfo(item.action)
                        const nameError = errors[fieldName(item.id, "name")]
                        const valueError = errors[fieldName(item.id, "value")]
                        const withError = errors[fieldName(item.id, "replaceWith")]
                        const rowError = nameError ?? valueError ?? withError
                        const target = item.name.trim()
                        const valid = !!target && !nameProblem(target)
                        const existing = valid && exists(target, index)
                        const notFound = valid && !existing && !!info.needsExisting
                        const type = VALUE_TYPES.find((entry) => entry.value === item.type)
                        return (
                            <li key={item.id}>
                                <div className={cn("flex items-start gap-2 rounded-xl border bg-background p-3", rowError && "border-destructive/40")}>
                                    <span className="mt-1.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-medium text-muted-foreground tabular-nums" aria-hidden>
                                        {index + 1}
                                    </span>
                                    <div className="min-w-0 flex-1 space-y-2">
                                        <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_12.5rem]">
                                            <div className="min-w-0">
                                                <Input
                                                    name={fieldName(item.id, "name")}
                                                    data-variables
                                                    aria-label={`Change ${index + 1}: variable`}
                                                    aria-invalid={!!nameError}
                                                    placeholder="subject, or candidate.email"
                                                    value={item.name}
                                                    onChange={(event) => update(item.id, { name: event.target.value })}
                                                    spellCheck={false}
                                                    autoComplete="off"
                                                    className="font-mono text-[13px]"
                                                />
                                                {valid && info.value !== "remove" && (
                                                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                                        <span
                                                            title={notFound ? "Nothing before this step makes it, so this change fails when the workflow runs unless it exists by then." : undefined}
                                                            className={cn(
                                                                "rounded-full px-1.5 py-px text-[10px] font-medium",
                                                                existing ? "bg-amber-500/10 text-amber-700 dark:text-amber-400" : notFound ? "bg-destructive/10 text-destructive" : "bg-primary/10 text-primary",
                                                            )}
                                                        >
                                                            {existing ? "Existing variable" : notFound ? "Not found before this step" : "New variable"}
                                                        </span>
                                                        <CopyToken token={`{{${target}}}`} title="How a later step uses it" />
                                                    </div>
                                                )}
                                            </div>
                                            <Select value={item.action} onValueChange={(action) => update(item.id, { action: action as ModifyAction })}>
                                                <SelectTrigger aria-label={`Change ${index + 1}: what to do`} className="w-full">
                                                    <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    {ACTION_GROUPS.map((group, groupIndex) => (
                                                        <SelectGroup key={group.kind}>
                                                            {groupIndex > 0 && <SelectSeparator />}
                                                            <SelectLabel>{group.label}</SelectLabel>
                                                            {group.actions.map((action) => (
                                                                <SelectItem key={action.value} value={action.value}>{action.label}</SelectItem>
                                                            ))}
                                                        </SelectGroup>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </div>

                                        {info.operand === "typed" && (
                                            <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_12.5rem]">
                                                <Textarea
                                                    name={fieldName(item.id, "value")}
                                                    data-variables
                                                    rows={1}
                                                    aria-label={`Change ${index + 1}: value`}
                                                    aria-invalid={!!valueError}
                                                    placeholder={VALUE_PLACEHOLDER[item.action]}
                                                    value={item.value}
                                                    onChange={(event) => update(item.id, { value: event.target.value })}
                                                    spellCheck={false}
                                                    className="max-h-40 min-h-9 py-1.5 font-mono text-[13px]"
                                                />
                                                <Select value={item.type} onValueChange={(next) => update(item.id, { type: next as ValueType })}>
                                                    <SelectTrigger aria-label={`Change ${index + 1}: how to read the value`} className="w-full">
                                                        <SelectValue />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        {VALUE_TYPES.map((entry) => (
                                                            <SelectItem key={entry.value} value={entry.value}>{entry.label}</SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                            </div>
                                        )}
                                        {info.operand === "typed" && type && item.type !== "auto" && item.type !== "text" && (
                                            <p className="text-xs text-muted-foreground">{type.hint}</p>
                                        )}

                                        {info.operand === "text" && (
                                            <Textarea
                                                name={fieldName(item.id, "value")}
                                                data-variables
                                                rows={1}
                                                aria-label={`Change ${index + 1}: text to add`}
                                                aria-invalid={!!valueError}
                                                placeholder={VALUE_PLACEHOLDER[item.action]}
                                                value={item.value}
                                                onChange={(event) => update(item.id, { value: event.target.value })}
                                                spellCheck={false}
                                                className="max-h-40 min-h-9 py-1.5 font-mono text-[13px]"
                                            />
                                        )}

                                        {info.operand === "number" && (
                                            <Input
                                                name={fieldName(item.id, "value")}
                                                data-variables
                                                aria-label={`Change ${index + 1}: number`}
                                                aria-invalid={!!valueError}
                                                placeholder={VALUE_PLACEHOLDER[item.action]}
                                                value={item.value}
                                                onChange={(event) => update(item.id, { value: event.target.value })}
                                                spellCheck={false}
                                                autoComplete="off"
                                                className="font-mono text-[13px]"
                                            />
                                        )}

                                        {info.operand === "find" && (
                                            <div className="grid gap-2 sm:grid-cols-2">
                                                <Input
                                                    name={fieldName(item.id, "value")}
                                                    data-variables
                                                    aria-label={`Change ${index + 1}: text to find`}
                                                    aria-invalid={!!valueError}
                                                    placeholder="Text to find"
                                                    value={item.value}
                                                    onChange={(event) => update(item.id, { value: event.target.value })}
                                                    spellCheck={false}
                                                    autoComplete="off"
                                                    className="font-mono text-[13px]"
                                                />
                                                <Input
                                                    name={fieldName(item.id, "replaceWith")}
                                                    data-variables
                                                    aria-label={`Change ${index + 1}: replace it with`}
                                                    aria-invalid={!!withError}
                                                    placeholder="Replace it with (can be empty)"
                                                    value={item.replaceWith}
                                                    onChange={(event) => update(item.id, { replaceWith: event.target.value })}
                                                    spellCheck={false}
                                                    autoComplete="off"
                                                    className="font-mono text-[13px]"
                                                />
                                            </div>
                                        )}

                                        {info.operand === "none" && (
                                            <p className="text-xs text-muted-foreground">
                                                {info.value === "remove" ? "Later steps can no longer use it. Nothing happens if it isn't there." : "Nothing else needed."}
                                            </p>
                                        )}

                                        {info.operand !== "none" && item.hidden && !item.value.trim() && (
                                            <p className="text-xs text-muted-foreground">The author hid this value when sharing. Enter your own.</p>
                                        )}
                                        {info.operand !== "none" && (
                                            <label className="flex w-fit cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                                                <Checkbox
                                                    checked={!!item.shareValue}
                                                    onCheckedChange={(checked) => update(item.id, { shareValue: checked === true })}
                                                    aria-label={`Change ${index + 1}: safe to share`}
                                                />
                                                Safe to share. Show this value if the workflow is made public
                                            </label>
                                        )}

                                        {rowError && <p className="text-xs text-destructive">{rowError}</p>}
                                    </div>
                                    <div className="flex shrink-0 items-start">
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon"
                                            className="size-8 text-muted-foreground"
                                            aria-label={`Move change ${index + 1} up`}
                                            data-pika="free"
                                            title="Move up"
                                            disabled={index === 0}
                                            onClick={() => move(index, -1)}
                                        >
                                            <ArrowUpIcon className="size-4" />
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon"
                                            className="size-8 text-muted-foreground"
                                            aria-label={`Move change ${index + 1} down`}
                                            data-pika="free"
                                            title="Move down"
                                            disabled={index === count - 1}
                                            onClick={() => move(index, 1)}
                                        >
                                            <ArrowDownIcon className="size-4" />
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon"
                                            className="size-8 text-muted-foreground hover:text-destructive"
                                            aria-label={`Remove change ${index + 1}`}
                                            title={count === 1 ? "A Modify step needs at least one change" : "Remove this change"}
                                            disabled={count === 1}
                                            onClick={() => remove(item.id)}
                                        >
                                            <Trash2Icon className="size-4" />
                                        </Button>
                                    </div>
                                </div>
                            </li>
                        )
                    })}
                </ol>

                <Button type="button" variant="outline" size="sm" onClick={add} disabled={count >= MAX_CHANGES}>
                    <PlusIcon className="size-4" />Add change
                </Button>
            </Section>
        </NodeDialog>
    )
}
