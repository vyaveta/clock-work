"use client"

import { useRef, useState, type KeyboardEvent, type ReactNode } from "react"
import { CheckIcon, CopyIcon, type LucideIcon } from "lucide-react"
import Image from "next/image"
import { toast } from "sonner"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { cn } from "@/lib/utils"
import type { VariableInfo } from "@/lib/workflow-variables"

/* Shared pieces for node settings dialogs, so every node looks and behaves the same. */

const VARIABLE_NAME = /^[A-Za-z_$][A-Za-z0-9_$]*$/
export const isVariableName = (value: string) => VARIABLE_NAME.test(value)
export const VARIABLE_NAME_HINT = "Use letters, numbers and underscores, starting with a letter."

/** A node's icon: a logo path or a Lucide icon. */
export function NodeGlyph({ icon: Icon, className, size = 20 }: { icon: string | LucideIcon; className?: string; size?: number }) {
    return typeof Icon === "string"
        ? <Image src={Icon} alt="" width={size} height={size} className={cn("object-contain", className)} />
        : <Icon className={className} />
}

/** A titled group of settings. `step` shows a numbered badge for setups done in order. */
export function Section({ title, description, step, action, children, className }: {
    title: ReactNode
    description?: ReactNode
    step?: number
    action?: ReactNode
    children: ReactNode
    className?: string
}) {
    return (
        <section className={cn("space-y-3", className)}>
            <div className="flex items-end justify-between gap-3">
                <div className="min-w-0">
                    <h3 className="flex items-center gap-2 text-sm font-semibold">
                        {step !== undefined && (
                            <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/12 text-[11px] font-semibold text-primary tabular-nums">{step}</span>
                        )}
                        {title}
                    </h3>
                    {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
                </div>
                {action}
            </div>
            {children}
        </section>
    )
}

/** Arrow keys move between options, as in a native radio group. */
export const radioKeys = (event: KeyboardEvent<HTMLElement>) => {
    const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0
    if (!step) return
    const radios = [...(event.currentTarget.querySelectorAll<HTMLButtonElement>("[role=radio]:not(:disabled)"))]
    const index = radios.indexOf(document.activeElement as HTMLButtonElement)
    const next = radios[(index + step + radios.length) % radios.length]
    if (!next) return
    event.preventDefault()
    next.focus()
    next.click()
}

/** A small single-choice switch, e.g. Photo | Reel. */
export function Segmented<T extends string>({ value, onChange, options, label, className }: {
    value: T
    onChange: (value: T) => void
    options: { value: T; label: string; icon?: LucideIcon; disabled?: boolean; title?: string }[]
    label: string
    className?: string
}) {
    return (
        <div role="radiogroup" aria-label={label} onKeyDown={radioKeys} className={cn("inline-flex rounded-lg border bg-muted/50 p-0.5", className)}>
            {options.map((option) => {
                const active = option.value === value
                return (
                    <button
                        key={option.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        tabIndex={active ? 0 : -1}
                        disabled={option.disabled}
                        title={option.title}
                        onClick={() => onChange(option.value)}
                        className={cn(
                            "inline-flex h-7 flex-1 items-center justify-center gap-1.5 rounded-md px-3 text-sm whitespace-nowrap transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-45",
                            active ? "bg-background font-medium text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
                        )}
                    >
                        {option.icon && <option.icon className="size-3.5" />}
                        {option.label}
                    </button>
                )
            })}
        </div>
    )
}

export type Choice<T extends string> = {
    value: T
    label: string
    description?: string
    icon?: string | LucideIcon
    /** Shown as a small tag, e.g. "Recommended". */
    badge?: string
    destructive?: boolean
}

/** Larger single-choice cards, for choices that need a line of explanation. */
export function ChoiceCards<T extends string>({ value, onChange, options, label, columns = 2, className }: {
    value: T
    onChange: (value: T) => void
    options: Choice<T>[]
    label: string
    columns?: 1 | 2 | 3
    className?: string
}) {
    return (
        <div
            role="radiogroup"
            aria-label={label}
            onKeyDown={radioKeys}
            className={cn("grid gap-2", columns === 3 ? "sm:grid-cols-3" : columns === 2 ? "sm:grid-cols-2" : "", className)}
        >
            {options.map((option) => {
                const active = option.value === value
                return (
                    <button
                        key={option.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        tabIndex={active ? 0 : -1}
                        onClick={() => onChange(option.value)}
                        className={cn(
                            "group flex items-start gap-2.5 rounded-xl border bg-background p-3 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                            active
                                ? option.destructive ? "border-destructive/60 bg-destructive/5 ring-1 ring-destructive/20" : "border-primary/60 bg-primary/5 ring-1 ring-primary/20"
                                : "hover:border-foreground/20 hover:bg-muted/40",
                        )}
                    >
                        {option.icon && (
                            <span className={cn(
                                "mt-px flex size-7 shrink-0 items-center justify-center rounded-lg border bg-background",
                                active && (option.destructive ? "border-destructive/30 text-destructive" : "border-primary/30 text-primary"),
                            )}>
                                <NodeGlyph icon={option.icon} size={16} className="size-4" />
                            </span>
                        )}
                        <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-1.5 text-sm font-medium">
                                {option.label}
                                {option.badge && <span className="rounded-full bg-muted px-1.5 py-px text-[10px] font-medium text-muted-foreground">{option.badge}</span>}
                            </span>
                            {option.description && <span className="mt-0.5 block text-xs text-muted-foreground">{option.description}</span>}
                        </span>
                        <span className={cn(
                            "mt-1 flex size-4 shrink-0 items-center justify-center rounded-full border transition-colors",
                            active ? (option.destructive ? "border-destructive bg-destructive" : "border-primary bg-primary") : "border-muted-foreground/30",
                        )}>
                            {active && <span className="size-1.5 rounded-full bg-background" />}
                        </span>
                    </button>
                )
            })}
        </div>
    )
}

/** Variables from earlier nodes; clicking one inserts it where the cursor is. */
export function VariableChips({ variables, onInsert, empty, max = 12 }: {
    variables: VariableInfo[]
    onInsert: (token: string) => void
    empty?: ReactNode
    max?: number
}) {
    const [all, setAll] = useState(false)
    if (!variables.length) {
        return <p className="text-xs text-muted-foreground">{empty ?? <>Connect an AI or trigger node before this one to fill the text with its output, like {"{{aiPost}}"}.</>}</p>
    }
    const shown = all ? variables : variables.slice(0, max)
    return (
        <div data-pika="free" className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-muted-foreground">Insert:</span>
            {shown.map((variable) => (
                <button
                    key={variable.path}
                    type="button"
                    title={variable.description}
                    // Keeps the cursor in the field being edited.
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => onInsert(`{{${variable.path}}}`)}
                    className="max-w-56 truncate rounded-md border bg-background px-1.5 py-0.5 font-mono text-[11px] text-primary transition-colors hover:border-primary/40 hover:bg-primary/5"
                >
                    {variable.path}
                </button>
            ))}
            {variables.length > shown.length && (
                <button type="button" onClick={() => setAll(true)} className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
                    +{variables.length - shown.length} more
                </button>
            )}
        </div>
    )
}

/** Puts `token` at the cursor of a text field and returns the new value. */
export function insertAtCursor(element: HTMLTextAreaElement | HTMLInputElement | null, current: string, token: string) {
    if (!element) return current + token
    const start = element.selectionStart ?? current.length
    const end = element.selectionEnd ?? current.length
    const next = current.slice(0, start) + token + current.slice(end)
    requestAnimationFrame(() => {
        element.focus()
        element.setSelectionRange(start + token.length, start + token.length)
    })
    return next
}

/**
 * Remembers the text field last used, so one row of variable chips can fill several fields.
 * Mark fields with `data-variables` and their form name; put `onFocusCapture` on a parent.
 */
export function useLastTextField() {
    const last = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null)
    return {
        onFocusCapture: (event: React.FocusEvent) => {
            const target = event.target
            if ((target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) && target.dataset.variables !== undefined) last.current = target
        },
        /** The field and its name, or null when no marked field was used yet. */
        current: () => last.current?.isConnected ? last.current : null,
    }
}

export function CharCount({ count, max, label = "characters" }: { count: number; max: number; label?: string }) {
    const over = count > max
    return (
        <span className={cn("tabular-nums", over ? "font-medium text-destructive" : count > max * 0.9 ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground")}>
            {count.toLocaleString()} / {max.toLocaleString()} {label}
        </span>
    )
}

const TOKEN = /(\{\{[^}]+\}\})/g
export const HAS_TOKEN = /\{\{[^}]+\}\}/

/** Text with {{variables}} marked, the way it looks before a run fills them in. */
export function TemplateText({ text, className }: { text: string; className?: string }) {
    return (
        <p className={cn("whitespace-pre-wrap break-words", className)}>
            {text.split(TOKEN).map((part, index) => HAS_TOKEN.test(part)
                ? <span key={index} className="rounded bg-primary/10 px-1 font-mono text-[0.85em] text-primary">{part.slice(2, -2).trim()}</span>
                : part)}
        </p>
    )
}

/** A link the browser can show as an image right now (no variables in it). */
export const previewableUrl = (value: string) => {
    if (!value || HAS_TOKEN.test(value)) return null
    try {
        const url = new URL(value)
        return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null
    } catch {
        return null
    }
}

/** A {{token}} that copies itself when clicked. */
export function CopyToken({ token, title }: { token: string; title?: string }) {
    const [copied, setCopied] = useState(false)
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(token)
            setCopied(true)
            setTimeout(() => setCopied(false), 1200)
        } catch {
            toast.error("Could not copy")
        }
    }
    return (
        <button
            type="button"
            title={title ? `${title}. Click to copy.` : "Click to copy"}
            data-pika="free"
            onClick={copy}
            className="inline-flex max-w-full items-center gap-1 truncate rounded-md border bg-background px-1.5 py-0.5 font-mono text-[11px] text-foreground/80 transition-colors hover:border-primary/40 hover:text-primary"
        >
            <span className="truncate">{token}</span>
            {copied ? <CheckIcon className="size-3 shrink-0 text-primary" /> : <CopyIcon className="size-3 shrink-0 opacity-50" />}
        </button>
    )
}

/**
 * The name later nodes use for this node's result, with the values it will hold.
 * `outputs` are paths below the name, e.g. ["rows", "Rows as objects"].
 */
export function ResultVariable({ id, value, onChange, error, outputs, fallback, wholeValue }: {
    id: string
    value: string
    onChange: (value: string) => void
    error?: string
    outputs: [path: string, description: string][]
    fallback: string
    /** What `{{name}}` itself holds, when it is useful on its own (e.g. AI text). */
    wholeValue?: string
}) {
    const name = isVariableName(value) ? value : fallback
    return (
        <div className="space-y-2 rounded-xl border bg-muted/30 p-3.5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <label htmlFor={id} className="text-sm font-medium">Save the result as</label>
                <Input
                    id={id}
                    value={value}
                    onChange={(event) => onChange(event.target.value.replace(/\s/g, ""))}
                    aria-invalid={!!error}
                    spellCheck={false}
                    autoComplete="off"
                    className="h-8 w-44 bg-background font-mono text-sm"
                />
            </div>
            {error
                ? <p className="text-xs text-destructive">{error}</p>
                : (
                    <div className="space-y-1.5">
                        <p className="text-xs text-muted-foreground">Later steps can use:</p>
                        <div className="flex flex-wrap gap-1.5">
                            {wholeValue && <CopyToken token={`{{${name}}}`} title={wholeValue} />}
                            {outputs.map(([path, description]) => <CopyToken key={path} token={`{{${name}.${path}}}`} title={description} />)}
                        </div>
                    </div>
                )}
        </div>
    )
}

/** An on/off setting with a line saying what it does. */
export function ToggleRow({ checked, onChange, title, children }: { checked: boolean; onChange: (checked: boolean) => void; title: string; children: ReactNode }) {
    return (
        // "relative" keeps the switch's hidden input inside the row, so it does not stretch the dialog.
        <label className="relative flex items-start gap-3 rounded-xl border bg-background p-3 text-sm">
            <Switch checked={checked} onCheckedChange={onChange} className="mt-0.5" />
            <span className="min-w-0">
                <span className="block font-medium">{title}</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">{children}</span>
            </span>
        </label>
    )
}

/** A gentle note inside a dialog. */
export function Note({ icon: Icon, tone = "muted", children, className }: { icon?: LucideIcon; tone?: "muted" | "warning" | "danger"; children: ReactNode; className?: string }) {
    return (
        <div className={cn(
            "flex gap-2 rounded-lg px-3 py-2 text-xs",
            tone === "warning" ? "bg-amber-500/10 text-amber-800 dark:text-amber-300"
                : tone === "danger" ? "bg-destructive/10 text-destructive"
                    : "bg-muted/60 text-muted-foreground",
            className,
        )}>
            {Icon && <Icon className="mt-px size-3.5 shrink-0" />}
            <div className="min-w-0">{children}</div>
        </div>
    )
}
