"use client"

import { useState, type FormEvent } from "react"
import { HourglassIcon } from "lucide-react"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Section, Segmented } from "@/features/executions/components/shared/fields"
import { NodeDialog } from "@/features/executions/components/shared/node-dialog"
import { cn } from "@/lib/utils"
import { DELAY_PRESETS, DELAY_UNITS, delayProblem, describeDelay, type DelayData, type DelayUnit } from "./config"

export function DelayDialog({ open, onOpenChange, value, onSave }: {
    open: boolean
    onOpenChange: (open: boolean) => void
    value: DelayData
    onSave: (value: DelayData) => void
}) {
    const [amount, setAmount] = useState(String(value.amount))
    const [unit, setUnit] = useState<DelayUnit>(value.unit)
    const [error, setError] = useState<string>()

    // Each opening starts from the saved settings.
    const [wasOpen, setWasOpen] = useState(open)
    if (open !== wasOpen) {
        setWasOpen(open)
        if (open) {
            setAmount(String(value.amount))
            setUnit(value.unit)
            setError(undefined)
        }
    }

    const wait: DelayData = { amount: amount.trim() ? Number(amount) : Number.NaN, unit }
    const problem = delayProblem(wait)

    const pick = (next: DelayData) => {
        setAmount(String(next.amount))
        setUnit(next.unit)
        setError(undefined)
    }

    const save = (event: FormEvent) => {
        event.preventDefault()
        if (problem) return setError(problem)
        onSave(wait)
        onOpenChange(false)
    }

    return (
        <NodeDialog
            open={open}
            onOpenChange={onOpenChange}
            icon={HourglassIcon}
            title="Delay"
            description="Pauses the run here, then carries on with the next step."
            onSubmit={save}
            size="sm"
            footer={problem ? undefined : <>Waits {describeDelay(wait)}, then moves on.</>}
        >
            <Section title="Wait for">
                <Field data-invalid={!!error}>
                    <FieldLabel htmlFor="delay-amount" className="sr-only">How long</FieldLabel>
                    <div className="flex flex-wrap items-center gap-2">
                        <Input
                            id="delay-amount"
                            type="number"
                            inputMode="numeric"
                            min={1}
                            step={1}
                            value={amount}
                            onChange={(event) => {
                                setAmount(event.target.value)
                                setError(undefined)
                            }}
                            aria-invalid={!!error}
                            className="w-28 tabular-nums"
                            autoFocus
                        />
                        <Segmented
                            label="Unit"
                            value={unit}
                            onChange={(next) => {
                                setUnit(next)
                                setError(undefined)
                            }}
                            options={DELAY_UNITS.map((item) => ({ value: item.value, label: item.label }))}
                            className="h-9 [&>button]:h-8"
                        />
                    </div>
                    {error
                        ? <FieldError>{error}</FieldError>
                        : <FieldDescription>Whole numbers, from 1 second up to 7 days.</FieldDescription>}
                </Field>
                <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs text-muted-foreground">Quick picks:</span>
                    {DELAY_PRESETS.map((preset) => {
                        const active = preset.amount === wait.amount && preset.unit === unit
                        return (
                            <button
                                key={`${preset.amount}-${preset.unit}`}
                                type="button"
                                onClick={() => pick(preset)}
                                aria-pressed={active}
                                className={cn(
                                    "rounded-full border px-2.5 py-0.5 text-xs transition-colors",
                                    active ? "border-primary/40 bg-primary/10 text-primary" : "bg-background text-muted-foreground hover:border-foreground/20 hover:text-foreground",
                                )}
                            >
                                {describeDelay(preset)}
                            </button>
                        )
                    })}
                </div>
            </Section>

            <Section title="How it works">
                <ul className="list-disc space-y-1.5 pl-4 text-xs text-muted-foreground">
                    <li>The wait starts when the run reaches this node. The steps connected after it run once the time is up.</li>
                    <li>Data from earlier steps is passed on unchanged, so later steps can use it as usual.</li>
                    <li>The run sleeps: nothing runs and nothing is used while it waits. Restarting or redeploying the app doesn&apos;t lose the wait.</li>
                    <li>Each run waits on its own. If the trigger starts another run meanwhile, both carry on.</li>
                    <li>Up to 7 days per Delay. On Inngest&apos;s free plan a whole run, waits included, can last up to 30 days.</li>
                </ul>
            </Section>
        </NodeDialog>
    )
}
