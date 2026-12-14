/**
 * If/Else node settings, shared by the editor (dialog, canvas label, branch handles) and the executor.
 * How the node decides, and what happens to each branch, is written up in documentation/DELAY_AND_IF_ELSE_NODES.md.
 */

/** Output handle ids. They are saved as each connection's `fromOutput`, so don't rename them. */
export const TRUE_OUTPUT = "true"
export const FALSE_OUTPUT = "false"
export const BRANCH_OUTPUTS = [TRUE_OUTPUT, FALSE_OUTPUT] as const

export type IfElseOperator =
    | "equals" | "not_equals" | "contains" | "not_contains" | "starts_with" | "ends_with"
    | "gt" | "gte" | "lt" | "lte"
    | "after" | "before"
    | "is_true" | "is_false"
    | "is_empty" | "not_empty"

export type OperatorKind = "text" | "number" | "date" | "boolean" | "any"

export type OperatorInfo = {
    value: IfElseOperator
    label: string
    kind: OperatorKind
    /** Compares the value with nothing else, e.g. "is empty". */
    unary?: boolean
}

export const OPERATOR_GROUPS: { kind: OperatorKind; label: string; operators: OperatorInfo[] }[] = [
    {
        kind: "text", label: "Text", operators: [
            { value: "equals", label: "is equal to", kind: "text" },
            { value: "not_equals", label: "is not equal to", kind: "text" },
            { value: "contains", label: "contains", kind: "text" },
            { value: "not_contains", label: "does not contain", kind: "text" },
            { value: "starts_with", label: "starts with", kind: "text" },
            { value: "ends_with", label: "ends with", kind: "text" },
        ],
    },
    {
        kind: "number", label: "Number", operators: [
            { value: "gt", label: "is greater than", kind: "number" },
            { value: "gte", label: "is at least", kind: "number" },
            { value: "lt", label: "is less than", kind: "number" },
            { value: "lte", label: "is at most", kind: "number" },
        ],
    },
    {
        kind: "date", label: "Date and time", operators: [
            { value: "after", label: "is after", kind: "date" },
            { value: "before", label: "is before", kind: "date" },
        ],
    },
    {
        kind: "boolean", label: "Yes or no", operators: [
            { value: "is_true", label: "is true", kind: "boolean", unary: true },
            { value: "is_false", label: "is false", kind: "boolean", unary: true },
        ],
    },
    {
        kind: "any", label: "Any value", operators: [
            { value: "is_empty", label: "is empty", kind: "any", unary: true },
            { value: "not_empty", label: "is not empty", kind: "any", unary: true },
        ],
    },
]

export const OPERATORS = OPERATOR_GROUPS.flatMap((group) => group.operators)
export const operatorInfo = (operator: IfElseOperator) => OPERATORS.find((item) => item.value === operator) ?? OPERATORS[0]

export type IfElseCondition = {
    id: string
    /** What to check, usually a variable from an earlier step, e.g. {{jobSearch.total}}. */
    value: string
    operator: IfElseOperator
    /** What to compare it with. Unused by operators like "is empty". Can hold variables too. */
    compareTo: string
}

export type IfElseData = {
    conditions: IfElseCondition[]
    /** "all": True only when every condition holds (AND). "any": True when at least one does (OR). */
    match: "all" | "any"
    /** Text comparisons treat "Yes" and "yes" as the same. */
    ignoreCase: boolean
}

export const MAX_CONDITIONS = 10

export const blankCondition = (id: string): IfElseCondition => ({ id, value: "", operator: "equals", compareTo: "" })

const text = (value: unknown) => (typeof value === "string" ? value : "")

/** Reads saved node data; a node that was never set up gets one blank condition. */
export function toIfElseData(data: unknown): IfElseData {
    const saved = (data && typeof data === "object" ? data : {}) as Partial<Record<keyof IfElseData, unknown>>
    const ids = new Set<string>()
    const conditions = (Array.isArray(saved.conditions) ? saved.conditions : [])
        .slice(0, MAX_CONDITIONS)
        .map((item, index): IfElseCondition => {
            const condition = (item && typeof item === "object" ? item : {}) as Record<string, unknown>
            // Ids only key the rows in the dialog; a missing or repeated one gets a stable stand-in.
            let id = text(condition.id) || `condition-${index}`
            if (ids.has(id)) id = `${id}-${index}`
            ids.add(id)
            const operator = OPERATORS.some((op) => op.value === condition.operator) ? condition.operator as IfElseOperator : "equals"
            return { id, value: text(condition.value), operator, compareTo: text(condition.compareTo) }
        })
    return {
        conditions: conditions.length ? conditions : [blankCondition("condition-0")],
        match: saved.match === "any" ? "any" : "all",
        ignoreCase: saved.ignoreCase !== false,
    }
}

/* Reading numbers and dates out of text. Shared by the dialog (typed-in values) and the run. */

const PLAIN_NUMBER = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/
// Thousands separators as sheets often show them: 1,234,567 or the Indian 12,34,567.
// "12,5" is not read as a number, because in many countries that comma is a decimal point.
const GROUPED_NUMBER = /^[+-]?(?:\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})(?:\.\d+)?$/

/** A number written as text, or null. No exponents, units or currency symbols. */
export function parseNumber(raw: string): number | null {
    const text = raw.trim()
    if (PLAIN_NUMBER.test(text)) return Number(text)
    if (GROUPED_NUMBER.test(text)) return Number(text.replace(/,/g, ""))
    return null
}

/** Relative times a date can be compared with: "now", "3 days ago", "in 2 hours". */
const RELATIVE_TIME = /^(?:now|(\d{1,6})\s*(second|minute|hour|day|week)s?\s+ago|in\s+(\d{1,6})\s*(second|minute|hour|day|week)s?)$/i
const UNIT_MS: Record<string, number> = { second: 1_000, minute: 60_000, hour: 3_600_000, day: 86_400_000, week: 604_800_000 }

/**
 * A moment in time (milliseconds) written as text, or null:
 * - "now", "3 days ago", "in 2 hours", counted from `now`;
 * - Unix timestamps in seconds (10 digits) or milliseconds (13 digits);
 * - dates the JavaScript Date parser reads, as long as they contain a 4-digit year
 *   (it otherwise accepts odd text such as "Dec 5", read as the year 2001).
 * Dates without a time zone, like "2026-12-31 09:00", are read in the server's time zone;
 * a date alone, like "2026-12-31", is midnight UTC.
 */
export function parseTime(raw: string, now: number): number | null {
    const text = raw.trim()
    const relative = RELATIVE_TIME.exec(text)
    if (relative) {
        if (relative[1] === undefined && relative[3] === undefined) return now
        const ago = relative[1] !== undefined
        const ms = Number(ago ? relative[1] : relative[3]) * UNIT_MS[(ago ? relative[2] : relative[4]).toLowerCase()]
        return ago ? now - ms : now + ms
    }
    if (/^\d{9,13}$/.test(text)) {
        const number = Number(text)
        return number < 1e11 ? number * 1000 : number
    }
    if (!/\d{4}/.test(text)) return null
    const time = Date.parse(text)
    return Number.isNaN(time) ? null : time
}

const HAS_VARIABLE = /\{\{[^}]+\}\}/

/**
 * What is wrong with the settings, or undefined when the node can run. Values that hold
 * variables are only known during a run, so only typed-in numbers and dates are checked here.
 */
export function conditionProblem(condition: IfElseCondition): { field: "value" | "compareTo"; message: string } | undefined {
    const info = operatorInfo(condition.operator)
    if (!condition.value.trim()) return { field: "value", message: "Choose what to check, like a variable from an earlier step." }
    if (info.unary) return undefined
    const compareTo = condition.compareTo.trim()
    if (!compareTo) return { field: "compareTo", message: "Enter what to compare it with." }
    if (HAS_VARIABLE.test(compareTo)) return undefined
    if (info.kind === "number" && parseNumber(compareTo) === null) {
        return { field: "compareTo", message: "Enter a number, like 10, 2.5 or 1,200." }
    }
    if (info.kind === "date" && parseTime(compareTo, Date.now()) === null) {
        return { field: "compareTo", message: "Enter a date like 2026-12-31, or now, 7 days ago, in 2 hours." }
    }
    return undefined
}

export function ifElseProblem(data: IfElseData) {
    if (!data.conditions.length) return "Add a condition."
    for (const [index, condition] of data.conditions.entries()) {
        const problem = conditionProblem(condition)
        if (problem) return data.conditions.length > 1 ? `Condition ${index + 1}: ${problem.message}` : problem.message
    }
    return undefined
}

/** "{{jobSearch.total}}" reads as "jobSearch.total" on the canvas. */
const plain = (value: string) => value.replace(/\{\{\s*([^}]+?)\s*\}\}/g, "$1").trim()

/** One line for the canvas, e.g. "jobSearch.total is greater than 0 (+1 more)". */
export function describeIfElse(data: IfElseData) {
    const [first, ...rest] = data.conditions
    if (!first || ifElseProblem(data)) return "Double-click to set up"
    const info = operatorInfo(first.operator)
    const line = [plain(first.value), info.label, info.unary ? "" : plain(first.compareTo)].filter(Boolean).join(" ")
    return rest.length ? `${line} (${data.match === "all" ? "and" : "or"} ${rest.length} more)` : line
}
