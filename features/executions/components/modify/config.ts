/**
 * Modify node settings, shared by the editor (dialog, canvas label) and the executor. What each
 * change does is written up in documentation/MODIFY_NODE.md; keep the two in step.
 */
import { HAS_VARIABLE, RESERVED_NAMES } from "@/features/executions/components/for-each/config"
import { parseNumber } from "@/features/executions/components/if-else/config"

export type ModifyAction =
    | "set"
    | "append" | "prepend" | "replace" | "upper" | "lower" | "trim"
    | "add" | "subtract" | "multiply" | "divide"
    | "push"
    | "remove"

/** How a value is read: "auto" keeps a lone {{variable}} as it is and reads anything else as text. */
export type ValueType = "auto" | "text" | "number" | "boolean" | "json"

export type ActionKind = "set" | "text" | "number" | "list" | "remove"

/**
 * What an action asks for: nothing, a value (with the type it is read as), some text, a number, or
 * text to find and what to put instead.
 */
export type ActionOperand = "none" | "typed" | "text" | "number" | "find"

export type ActionInfo = {
    value: ModifyAction
    label: string
    operand: ActionOperand
    /** Fails when the variable isn't there yet (apply.ts), so the dialog warns about a name it can't find. */
    needsExisting?: true
}

export const ACTION_GROUPS: { kind: ActionKind; label: string; actions: ActionInfo[] }[] = [
    { kind: "set", label: "Set", actions: [
        { value: "set", label: "Set to", operand: "typed" },
    ] },
    { kind: "text", label: "Text", actions: [
        { value: "append", label: "Add to the end", operand: "text" },
        { value: "prepend", label: "Add to the start", operand: "text" },
        { value: "replace", label: "Find and replace", operand: "find", needsExisting: true },
        { value: "upper", label: "Make upper case", operand: "none", needsExisting: true },
        { value: "lower", label: "Make lower case", operand: "none", needsExisting: true },
        { value: "trim", label: "Trim spaces", operand: "none", needsExisting: true },
    ] },
    { kind: "number", label: "Number", actions: [
        { value: "add", label: "Add", operand: "number" },
        { value: "subtract", label: "Subtract", operand: "number" },
        { value: "multiply", label: "Multiply by", operand: "number", needsExisting: true },
        { value: "divide", label: "Divide by", operand: "number", needsExisting: true },
    ] },
    { kind: "list", label: "List", actions: [
        { value: "push", label: "Add an item", operand: "typed" },
    ] },
    { kind: "remove", label: "Remove", actions: [
        { value: "remove", label: "Remove the variable", operand: "none" },
    ] },
]

export const ACTIONS = ACTION_GROUPS.flatMap((group) => group.actions)
export const actionInfo = (action: ModifyAction) => ACTIONS.find((item) => item.value === action) ?? ACTIONS[0]

export const VALUE_TYPES: { value: ValueType; label: string; hint: string }[] = [
    { value: "auto", label: "Auto", hint: "A lone {{variable}} keeps its own type (number, list, object). Anything else is text." },
    { value: "text", label: "Text", hint: "Always text." },
    { value: "number", label: "Number", hint: "A number, like 10, 2.5 or 1,200." },
    { value: "boolean", label: "Yes / No", hint: "true, yes, on, 1 or checked count as yes; false, no, off, 0 or unchecked as no." },
    { value: "json", label: "List or object", hint: "JSON, like [1, 2] or {\"name\": \"Ada\"}." },
]

export type ModifyChange = {
    id: string
    /** The variable to add or change: a name like subject, or a path like candidate.email. */
    name: string
    action: ModifyAction
    /** The value, the text to add, the number, or what to find. Can hold {{variables}}. */
    value: string
    /** Find and replace: what to put instead. */
    replaceWith: string
    /** How "Set to" and "Add an item" read the value. */
    type: ValueType
    /**
     * The author's choice to show this row's typed-in values when the workflow is shared in public. Off by
     * default: a value typed here may be personal. A {{variable}} is always shown, it is not anyone's data.
     */
    shareValue?: boolean
    /** Set on a shared copy where the author's value was hidden, so the dialog can say why the row is empty. */
    hidden?: boolean
}

export type ModifyData = {
    changes: ModifyChange[]
}

/** What the run history records for each change (`report({ input: { changes } })`). */
export type ChangeOutcome = {
    variable: string
    action: string
    /** The new value, shortened; or REMOVED / NOTHING_TO_REMOVE. */
    result: string
}
export const REMOVED = "Removed"
export const NOTHING_TO_REMOVE = "Nothing to remove"

export const MAX_CHANGES = 25
/** For one typed-in value. Longer text belongs in a variable. */
export const MAX_VALUE_LENGTH = 10_000
const MAX_NAME_LENGTH = 100
const MAX_NAME_PARTS = 8

export const blankChange = (id: string): ModifyChange => ({ id, name: "", action: "set", value: "", replaceWith: "", type: "auto" })

const text = (value: unknown) => (typeof value === "string" ? value : "")

/** Reads saved node data; a node that was never set up gets one blank change. */
export function toModifyData(data: unknown): ModifyData {
    const saved = (data && typeof data === "object" ? data : {}) as { changes?: unknown }
    const ids = new Set<string>()
    const changes = (Array.isArray(saved.changes) ? saved.changes : [])
        .slice(0, MAX_CHANGES)
        .map((item, index): ModifyChange => {
            const change = (item && typeof item === "object" ? item : {}) as Record<string, unknown>
            // Ids only key the rows in the dialog; a missing or repeated one gets a stable stand-in.
            let id = text(change.id) || `change-${index}`
            if (ids.has(id)) id = `${id}-${index}`
            ids.add(id)
            return {
                id,
                name: text(change.name),
                action: ACTIONS.some((action) => action.value === change.action) ? change.action as ModifyAction : "set",
                value: text(change.value),
                replaceWith: text(change.replaceWith),
                type: VALUE_TYPES.some((type) => type.value === change.type) ? change.type as ValueType : "auto",
                // Only a real `true` counts: anything else (missing, "yes", 1) keeps the value private.
                ...(change.shareValue === true ? { shareValue: true } : {}),
                ...(change.hidden === true ? { hidden: true } : {}),
            }
        })
    return { changes: changes.length ? changes : [blankChange("change-0")] }
}

/* Names. A name is a variable ("subject") or a path into one ("candidate.email", "item.[First name]"),
   the way {{...}} writes them. The first part is a plain word; later parts are words or [bracketed names]. */

/** Parts that would reach into JavaScript's own objects instead of the run's data. */
const UNSAFE_PARTS = new Set(["__proto__", "constructor", "prototype"])
/** Words the template language already uses: a variable with one of these names can't be read back with {{name}}. */
const TEMPLATE_WORDS = new Set([
    "if", "unless", "each", "with", "lookup", "log", "this", "else", "json", "true", "false", "null", "undefined",
    "blockHelperMissing", "helperMissing",
])
const FIRST_PART = /^[A-Za-z_$][\w$]*/
const LATER_PART = /^[\w$]+/
const BRACKET_PART = /^\[([^\]]+)\]/

/** The parts of a name, or null when it isn't one. Doesn't judge which names are allowed: see nameProblem. */
export function parseName(raw: string): string[] | null {
    const name = raw.trim()
    if (!name || name.length > MAX_NAME_LENGTH) return null
    const parts: string[] = []
    let rest = name
    while (rest) {
        const bracket = parts.length ? BRACKET_PART.exec(rest) : null
        const token = bracket ?? (parts.length ? LATER_PART : FIRST_PART).exec(rest)
        if (!token) return null
        parts.push(bracket ? bracket[1] : token[0])
        rest = rest.slice(token[0].length)
        if (!rest) break
        // Parts are separated by one dot, and a dot has to be followed by another part.
        if (!rest.startsWith(".") || rest.length === 1) return null
        rest = rest.slice(1)
    }
    return parts.length <= MAX_NAME_PARTS ? parts : null
}

/** Why a name can't be used, or undefined when it can. */
export function nameProblem(raw: string): string | undefined {
    if (!raw.trim()) return "Name the variable to add or change, like subject or candidate.email."
    const parts = parseName(raw)
    if (!parts) return "Use letters, numbers and underscores, starting with a letter. A dot reaches inside a variable, like candidate.email."
    const unsafe = parts.find((part) => UNSAFE_PARTS.has(part))
    if (unsafe) return `"${unsafe}" can't be used in a name.`
    if (RESERVED_NAMES.includes(parts[0])) return `"${parts[0]}" is used by the For each node itself. Choose another name.`
    if (TEMPLATE_WORDS.has(parts[0])) return `"${parts[0]}" is a word the template language already uses, so {{${parts[0]}}} could not be read back. Choose another name.`
    return undefined
}

/* Reading yes or no out of text. The same words as If/Else's yes-or-no operators (if-else/evaluate.ts). */

const TRUE_WORDS = new Set(["true", "yes", "y", "on", "1", "checked"])
const FALSE_WORDS = new Set(["false", "no", "n", "off", "0", "unchecked"])

export function parseYesNo(value: unknown): boolean | null {
    if (typeof value === "boolean") return value
    if (typeof value === "number") return value === 1 ? true : value === 0 ? false : null
    if (typeof value !== "string") return null
    const word = value.trim().toLowerCase()
    return TRUE_WORDS.has(word) ? true : FALSE_WORDS.has(word) ? false : null
}

export type ChangeField = "name" | "value" | "replaceWith"

const NUMBER_HINT = "Enter a number, like 5, 2.5 or 1,200, or a variable."

/** The problem with a typed-in value for "Set to" and "Add an item". Variables are only known during a run, so they are skipped. */
function typedProblem(change: ModifyChange): string | undefined {
    const value = change.value.trim()
    if (change.type === "auto" || change.type === "text") return undefined
    if (!value) {
        return change.type === "number" ? NUMBER_HINT
            : change.type === "boolean" ? "Enter yes or no, or a variable."
                : "Enter a list or an object, like [1, 2] or {\"name\": \"Ada\"}, or a variable."
    }
    if (HAS_VARIABLE.test(value)) return undefined
    if (change.type === "number") return parseNumber(value) === null ? NUMBER_HINT : undefined
    if (change.type === "boolean") return parseYesNo(value) === null ? "Enter yes or no (true or false), or a variable." : undefined
    try {
        JSON.parse(value)
        return undefined
    } catch {
        return "That isn't valid JSON. A list looks like [1, 2] and an object like {\"name\": \"Ada\"}."
    }
}

/** What is wrong with a change, or undefined when it can run. */
export function changeProblem(change: ModifyChange): { field: ChangeField; message: string } | undefined {
    const name = nameProblem(change.name)
    if (name) return { field: "name", message: name }
    if (change.value.length > MAX_VALUE_LENGTH || change.replaceWith.length > MAX_VALUE_LENGTH) {
        return { field: change.value.length > MAX_VALUE_LENGTH ? "value" : "replaceWith", message: `That is too long. Keep it under ${MAX_VALUE_LENGTH.toLocaleString()} characters, or put the text in a variable.` }
    }
    switch (actionInfo(change.action).operand) {
        case "text":
            // Spaces alone are allowed: adding a space is a real change.
            return change.value === "" ? { field: "value", message: "Enter the text to add, or a variable." } : undefined
        case "find":
            return change.value === "" ? { field: "value", message: "Enter the text to find." } : undefined
        case "number": {
            const value = change.value.trim()
            if (!value) return { field: "value", message: NUMBER_HINT }
            if (HAS_VARIABLE.test(value)) return undefined
            const number = parseNumber(value)
            if (number === null) return { field: "value", message: NUMBER_HINT }
            if (change.action === "divide" && number === 0) return { field: "value", message: "A number can't be divided by zero." }
            return undefined
        }
        case "typed": {
            const message = typedProblem(change)
            return message ? { field: "value", message } : undefined
        }
        default:
            return undefined
    }
}

/** The first thing wrong with the settings, or undefined when the node can run. */
export function modifyProblem(data: ModifyData) {
    if (!data.changes.length) return "Add a change."
    for (const [index, change] of data.changes.entries()) {
        const problem = changeProblem(change)
        if (problem) return data.changes.length > 1 ? `Change ${index + 1}: ${problem.message}` : problem.message
    }
    return undefined
}

const VERBS: Record<ModifyAction, string> = {
    set: "Set", append: "Add to", prepend: "Add to", replace: "Replace in", upper: "Upper-case", lower: "Lower-case", trim: "Trim",
    add: "Add to", subtract: "Subtract from", multiply: "Multiply", divide: "Divide", push: "Add an item to", remove: "Remove",
}

/** One line for the canvas, e.g. "Set subject (+2 more)". */
export function describeModify(data: ModifyData) {
    const [first, ...rest] = data.changes
    if (!first || modifyProblem(data)) return "Double-click to set up"
    const line = `${VERBS[first.action]} ${first.name.trim()}`
    return rest.length ? `${line} (+${rest.length} more)` : line
}

const names = (list: string[]) => (list.length <= 3 ? list.join(", ") : `${list.length} variables`)

/** The line under a Modify step in the run history, from what it recorded, e.g. "Changed subject, body". */
export function summarizeChanges(input: unknown): string | undefined {
    const recorded = input && typeof input === "object" && "changes" in input && Array.isArray(input.changes) ? input.changes : []
    const changed: string[] = []
    const removed: string[] = []
    for (const item of recorded) {
        if (!item || typeof item !== "object") continue
        const { variable, result } = item as Record<string, unknown>
        if (typeof variable !== "string") continue
        const list = result === REMOVED ? removed : result === NOTHING_TO_REMOVE ? [] : changed
        if (!list.includes(variable)) list.push(variable)
    }
    const parts = [changed.length ? `Changed ${names(changed)}` : "", removed.length ? `Removed ${names(removed)}` : ""].filter(Boolean)
    return parts.length ? parts.join("; ") : undefined
}
