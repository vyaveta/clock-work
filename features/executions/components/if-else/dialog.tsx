"use client"

import { useState, type FormEvent } from "react"
import { createId } from "@paralleldrive/cuid2"
import { PlusIcon, SplitIcon, Trash2Icon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Section, Segmented, VariableChips, insertAtCursor, useLastTextField } from "@/features/executions/components/shared/fields"
import { AsideTitle, NodeDialog } from "@/features/executions/components/shared/node-dialog"
import type { VariableInfo } from "@/lib/workflow-variables"
import { cn } from "@/lib/utils"
import {
    MAX_CONDITIONS, OPERATOR_GROUPS, blankCondition, conditionProblem, operatorInfo,
    type IfElseCondition, type IfElseData, type IfElseOperator, type OperatorKind,
} from "./config"

type Field = "value" | "compareTo"
/** Errors keyed by input name: `${conditionId}:${field}`. */
type Errors = Record<string, string>

const fieldName = (id: string, field: Field) => `${id}:${field}`

const COMPARE_PLACEHOLDER: Record<OperatorKind, string> = {
    text: "Text, or a {{variable}}",
    number: "A number, like 10",
    date: "now, 3 days ago, 2026-12-31",
    boolean: "",
    any: "",
}

export function IfElseDialog({ open, onOpenChange, value, onSave, variables }: {
    open: boolean
    onOpenChange: (open: boolean) => void
    value: IfElseData
    onSave: (value: IfElseData) => void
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

    const change = (changes: Partial<IfElseData>) => {
        setForm((current) => ({ ...current, ...changes }))
        setErrors({})
    }
    const update = (id: string, changes: Partial<IfElseCondition>) => {
        setForm((current) => ({
            ...current,
            conditions: current.conditions.map((condition) => condition.id === id ? { ...condition, ...changes } : condition),
        }))
        setErrors({})
    }
    const add = () => change({ conditions: [...form.conditions, blankCondition(createId())] })
    const remove = (id: string) => change({ conditions: form.conditions.filter((condition) => condition.id !== id) })

    // A variable chip goes into the field used last, or else at the end of the first condition's value.
    const insert = (token: string) => {
        const element = lastField.current()
        const [id, field] = (element?.name ?? "").split(":") as [string, Field | undefined]
        const target = form.conditions.find((condition) => condition.id === id)
        if (target && element && (field === "value" || field === "compareTo")) {
            update(target.id, { [field]: insertAtCursor(element, target[field], token) })
            return
        }
        const first = form.conditions[0]
        if (first) update(first.id, { value: first.value + token })
    }

    const save = (event: FormEvent) => {
        event.preventDefault()
        const next: Errors = {}
        for (const condition of form.conditions) {
            const problem = conditionProblem(condition)
            if (problem) next[fieldName(condition.id, problem.field)] = problem.message
        }
        const firstError = Object.keys(next)[0]
        if (firstError) {
            setErrors(next)
            // The field is already on screen, so it can take focus straight away.
            event.currentTarget.querySelector<HTMLInputElement>(`input[name="${CSS.escape(firstError)}"]`)?.focus()
            return
        }
        // Operators like "is empty" compare with nothing, so a leftover value isn't kept.
        onSave({
            ...form,
            conditions: form.conditions.map((condition) => ({
                ...condition,
                value: condition.value.trim(),
                compareTo: operatorInfo(condition.operator).unary ? "" : condition.compareTo.trim(),
            })),
        })
        onOpenChange(false)
    }

    const count = form.conditions.length
    const several = count > 1
    const example = variables[0] ? `{{${variables[0].path}}}` : "{{variable}}"

    const aside = (
        <div className="space-y-6 text-sm">
            <div>
                <AsideTitle>Two branches</AsideTitle>
                <ul className="space-y-2.5 text-xs text-muted-foreground">
                    <li className="flex gap-2">
                        <span className="mt-0.5 size-2.5 shrink-0 rounded-full bg-emerald-500" />
                        <span>
                            <span className="font-medium text-foreground">True</span> (top output) runs when
                            {several ? (form.match === "all" ? " every condition is met." : " at least one condition is met.") : " the condition is met."}
                        </span>
                    </li>
                    <li className="flex gap-2">
                        <span className="mt-0.5 size-2.5 shrink-0 rounded-full bg-slate-500" />
                        <span><span className="font-medium text-foreground">False</span> (bottom output) runs otherwise.</span>
                    </li>
                </ul>
                <p className="mt-3 text-xs text-muted-foreground">
                    Steps on the branch not taken are skipped, along with the steps after them. A step joined to both
                    branches runs either way. The data passes through unchanged.
                </p>
            </div>
            <div>
                <AsideTitle>How values are compared</AsideTitle>
                <ul className="list-disc space-y-1.5 pl-4 text-xs text-muted-foreground">
                    <li><span className="text-foreground">Text</span> ignores spaces at either end. Lists and objects are compared as their JSON text.</li>
                    <li><span className="text-foreground">Numbers</span> can be written 10, -2.5 or 1,200. &ldquo;is equal to&rdquo; also treats 5 and 5.0 as equal.</li>
                    <li><span className="text-foreground">Dates</span> can be 2026-12-31, a full ISO time, a Unix timestamp, or now, 3 days ago, in 2 hours.</li>
                    <li><span className="text-foreground">Yes or no</span>: true, yes, on, 1 and checked count as true; false, no, off, 0 and unchecked as false.</li>
                    <li><span className="text-foreground">Is empty</span>: nothing at all, blank text, an empty list or an empty object.</li>
                    <li>If a value can&apos;t be compared, say text where a number is needed, that condition is false and the run&apos;s history says why.</li>
                </ul>
            </div>
        </div>
    )

    return (
        <NodeDialog
            open={open}
            onOpenChange={onOpenChange}
            icon={SplitIcon}
            title="If/Else"
            description="Checks values from earlier steps and carries on down the True or the False branch."
            onSubmit={save}
            onFocusCapture={lastField.onFocusCapture}
            aside={aside}
            footer={several ? `True when ${form.match === "all" ? `all ${count} conditions are met` : `any of the ${count} conditions is met`}` : undefined}
        >
            <Section
                title="Conditions"
                description="What to check, how, and what to compare it with."
                action={<span className="text-xs text-muted-foreground tabular-nums">{count} of {MAX_CONDITIONS}</span>}
            >
                <VariableChips
                    variables={variables}
                    onInsert={insert}
                    empty={<>Connect a trigger or another step before this one to check its values, like {"{{jobSearch.total}}"}. You can also type text.</>}
                />

                {several && (
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span>Go down True when</span>
                        <Segmented
                            label="How the conditions combine"
                            value={form.match}
                            onChange={(match) => change({ match })}
                            options={[
                                { value: "all", label: "all", title: "Every condition must be met (AND)" },
                                { value: "any", label: "any", title: "One condition is enough (OR)" },
                            ]}
                        />
                        <span>of these are met.</span>
                    </div>
                )}

                <ol className="space-y-0">
                    {form.conditions.map((condition, index) => {
                        const info = operatorInfo(condition.operator)
                        const valueError = errors[fieldName(condition.id, "value")]
                        const compareError = errors[fieldName(condition.id, "compareTo")]
                        return (
                            <li key={condition.id}>
                                {index > 0 && (
                                    <div className="flex items-center gap-2 py-1.5 pl-4 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase" aria-hidden>
                                        <span className="h-3 w-px bg-border" />
                                        {form.match === "all" ? "and" : "or"}
                                    </div>
                                )}
                                <div className={cn("rounded-xl border bg-background p-3", (valueError || compareError) && "border-destructive/40")}>
                                    <div className="flex items-start gap-2">
                                        <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[minmax(0,1fr)_10.5rem_minmax(0,1fr)]">
                                            <Input
                                                name={fieldName(condition.id, "value")}
                                                data-variables
                                                aria-label={`Condition ${index + 1}: what to check`}
                                                aria-invalid={!!valueError}
                                                placeholder={example}
                                                value={condition.value}
                                                onChange={(event) => update(condition.id, { value: event.target.value })}
                                                spellCheck={false}
                                                autoComplete="off"
                                                className="font-mono text-[13px]"
                                            />
                                            <Select value={condition.operator} onValueChange={(operator) => update(condition.id, { operator: operator as IfElseOperator })}>
                                                <SelectTrigger aria-label={`Condition ${index + 1}: how to compare`} className="w-full">
                                                    <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    {OPERATOR_GROUPS.map((group, groupIndex) => (
                                                        <SelectGroup key={group.kind}>
                                                            {groupIndex > 0 && <SelectSeparator />}
                                                            <SelectLabel>{group.label}</SelectLabel>
                                                            {group.operators.map((operator) => (
                                                                <SelectItem key={operator.value} value={operator.value}>{operator.label}</SelectItem>
                                                            ))}
                                                        </SelectGroup>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                            {info.unary ? (
                                                <p className="hidden items-center text-xs text-muted-foreground sm:flex">Nothing to compare with.</p>
                                            ) : (
                                                <Input
                                                    name={fieldName(condition.id, "compareTo")}
                                                    data-variables
                                                    aria-label={`Condition ${index + 1}: compare with`}
                                                    aria-invalid={!!compareError}
                                                    placeholder={COMPARE_PLACEHOLDER[info.kind]}
                                                    value={condition.compareTo}
                                                    onChange={(event) => update(condition.id, { compareTo: event.target.value })}
                                                    spellCheck={false}
                                                    autoComplete="off"
                                                    className="font-mono text-[13px]"
                                                />
                                            )}
                                        </div>
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon"
                                            className="size-9 shrink-0 text-muted-foreground hover:text-destructive"
                                            aria-label={`Remove condition ${index + 1}`}
                                            title={count === 1 ? "An If/Else needs at least one condition" : "Remove this condition"}
                                            disabled={count === 1}
                                            onClick={() => remove(condition.id)}
                                        >
                                            <Trash2Icon className="size-4" />
                                        </Button>
                                    </div>
                                    {(valueError || compareError) && <p className="mt-1.5 text-xs text-destructive">{valueError ?? compareError}</p>}
                                </div>
                            </li>
                        )
                    })}
                </ol>

                <Button type="button" variant="outline" size="sm" onClick={add} disabled={count >= MAX_CONDITIONS}>
                    <PlusIcon className="size-4" />Add condition
                </Button>
            </Section>

            <Section title="Options">
                <div className="flex items-start gap-3 rounded-xl border bg-muted/30 p-3.5">
                    <Switch id="if-else-ignore-case" checked={form.ignoreCase} onCheckedChange={(ignoreCase) => change({ ignoreCase })} className="mt-0.5" />
                    <div>
                        <Label htmlFor="if-else-ignore-case" className="text-sm font-medium">Ignore letter case</Label>
                        <p className="mt-0.5 text-xs text-muted-foreground">&ldquo;Remote&rdquo; matches &ldquo;remote&rdquo;. Applies to the text comparisons.</p>
                    </div>
                </div>
            </Section>
        </NodeDialog>
    )
}
