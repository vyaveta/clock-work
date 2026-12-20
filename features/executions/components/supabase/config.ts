import { preview } from "@/features/chat/failure"
import { resultNameProblem, textOf } from "@/features/chat/rules"
import { HAS_VARIABLE, WHOLE_VARIABLE } from "../for-each/config"
import { parseNumber } from "../if-else/config"
import { MAX_VALUE_LENGTH, VALUE_TYPES, parseYesNo, type ValueType } from "../modify/config"

/**
 * Supabase settings, shared by the dialog, the canvas card, the request builder and the run.
 * Written up in documentation/SUPABASE_AND_REDIS_NODES.md; keep the two in step.
 */

export type SupabaseAction = "select" | "insert" | "update" | "upsert" | "delete" | "rpc"

export const SUPABASE_ACTIONS: { value: SupabaseAction; label: string; description: string }[] = [
    { value: "select", label: "Get rows", description: "Read rows from a table, with filters and an order." },
    { value: "insert", label: "Add rows", description: "Add one row, or a whole list of them." },
    { value: "update", label: "Update rows", description: "Change the rows that match the filters." },
    { value: "upsert", label: "Add or update", description: "Add a row, or change it if it already exists." },
    { value: "delete", label: "Delete rows", description: "Remove the rows that match the filters." },
    { value: "rpc", label: "Run a function", description: "Call a Postgres function you wrote in Supabase." },
]

export type FilterOperator = "eq" | "neq" | "gt" | "gte" | "lt" | "lte" | "contains" | "starts" | "pattern" | "in" | "null" | "notnull"

export const FILTER_OPERATORS: { value: FilterOperator; label: string; needsValue: boolean; hint?: string }[] = [
    { value: "eq", label: "is equal to", needsValue: true },
    { value: "neq", label: "is not equal to", needsValue: true },
    { value: "gt", label: "is greater than", needsValue: true },
    { value: "gte", label: "is at least", needsValue: true },
    { value: "lt", label: "is less than", needsValue: true },
    { value: "lte", label: "is at most", needsValue: true },
    { value: "contains", label: "contains", needsValue: true, hint: "Not case sensitive." },
    { value: "starts", label: "starts with", needsValue: true, hint: "Not case sensitive." },
    { value: "pattern", label: "matches a pattern", needsValue: true, hint: "Not case sensitive. Use * for anything, like jo*n." },
    { value: "in", label: "is one of", needsValue: true, hint: "Separate the values with commas, or use a list variable." },
    { value: "null", label: "is empty", needsValue: false },
    { value: "notnull", label: "is not empty", needsValue: false },
]

export const operatorInfo = (operator: FilterOperator) => FILTER_OPERATORS.find((item) => item.value === operator) ?? FILTER_OPERATORS[0]

/** How a value for a column is read: the types Modify has, and "null" to empty the column. */
export type FieldType = ValueType | "null"

export const FIELD_TYPES: { value: FieldType; label: string; hint: string }[] = [
    ...VALUE_TYPES,
    { value: "null", label: "Empty (null)", hint: "The column is set to NULL, whatever is typed." },
]

export type SupabaseFilter = { id: string; column: string; operator: FilterOperator; value: string }
/** One column and its value (or one argument of a function and its value). */
export type FieldRow = { id: string; name: string; value: string; type: FieldType }

export type SupabaseData = {
    variableName: string
    /** The saved Supabase project and key (a credential). */
    credentialId: string
    action: SupabaseAction
    table: string
    /** Empty for public, the schema every project has. */
    schema: string
    /** Get rows: the columns to return, comma separated. Empty for all of them. */
    columns: string
    filters: SupabaseFilter[]
    orderBy: string
    descending: boolean
    /** A number, or a {{variable}} that holds one. Empty means 100. */
    limit: string
    offset: string
    /** Where the values come from: typed in as columns, or one variable that holds an object or a list of them. */
    valuesFrom: "fields" | "variable"
    values: FieldRow[]
    valuesVariable: string
    /** Add or update: the columns that make a row "the same row". Empty for the table's primary key. */
    onConflict: string
    /** Add or update: change the row that is there, or leave it as it is. */
    ifExists: "update" | "skip"
    /** Ask Supabase for the rows it saved, so later steps can use them. Needs permission to read the table. */
    returnRows: boolean
    functionName: string
}

export const DEFAULT_SUPABASE: SupabaseData = {
    variableName: "supabase",
    credentialId: "",
    action: "select",
    table: "",
    schema: "",
    columns: "",
    filters: [],
    orderBy: "",
    descending: false,
    limit: "100",
    offset: "",
    valuesFrom: "fields",
    values: [],
    valuesVariable: "",
    onConflict: "",
    ifExists: "update",
    returnRows: true,
    functionName: "",
}

export const MAX_FILTERS = 20
export const MAX_FIELDS = 60
/** Rows one step reads, or adds from a list. */
export const MAX_ROWS = 1000
export const DEFAULT_LIMIT = 100
/** What one step may read back: it is kept in the run, which can only hold so much. */
export const MAX_RESULT_BYTES = 2 * 1024 * 1024
/** What one step may send. */
export const MAX_BODY_BYTES = 2 * 1024 * 1024

/* Names. A table, schema or function is a plain word: Supabase makes them lower case with underscores. */

export const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_$]{0,62}$/
/** A column. Spaces are allowed, because tables made from a spreadsheet have them. */
export const COLUMN_NAME = /^[A-Za-z_][A-Za-z0-9_$ ]{0,62}$/
/** A column in a filter or an order: a JSON field inside a column can be reached with -> or ->>. */
export const FILTER_COLUMN = /^[A-Za-z_][A-Za-z0-9_$ ]{0,62}(?:->>?[A-Za-z0-9_$]{1,63}){0,3}$/
/** The columns to return: names, and what Supabase's select accepts around them (aliases, other tables). */
export const SELECT_LIST = /^[A-Za-z0-9_$*:.,()!\s-]{1,500}$/

const IDENTIFIER_HINT = "Use letters, numbers and underscores, starting with a letter or an underscore, like job_posts."

const text = (value: unknown) => (typeof value === "string" ? value : "")
const pick = <T extends string>(list: readonly T[], value: unknown, fallback: T): T => list.find((item) => item === value) ?? fallback

/** A list read from saved data: at most `max` items, each with an id that no other row has. */
function readRows<T extends { id: string }>(raw: unknown, max: number, read: (item: Record<string, unknown>, id: string) => Omit<T, "id">): T[] {
    const ids = new Set<string>()
    return (Array.isArray(raw) ? raw : []).slice(0, max).map((entry, index) => {
        const item = (entry && typeof entry === "object" ? entry : {}) as Record<string, unknown>
        // Ids only key the rows in the dialog; a missing or repeated one gets a stable stand-in.
        let id = text(item.id) || `row-${index}`
        if (ids.has(id)) id = `${id}-${index}`
        ids.add(id)
        return { id, ...read(item, id) } as T
    })
}

/** A step's saved settings, with anything missing or of the wrong kind replaced by the default. */
export function toSupabaseData(raw: unknown): SupabaseData {
    const data = raw && typeof raw === "object" ? raw as Record<string, unknown> : {}
    return {
        variableName: textOf(data.variableName, DEFAULT_SUPABASE.variableName),
        credentialId: textOf(data.credentialId),
        action: pick(SUPABASE_ACTIONS.map((item) => item.value), data.action, DEFAULT_SUPABASE.action),
        table: text(data.table).trim(),
        schema: text(data.schema).trim(),
        columns: text(data.columns).trim(),
        filters: readRows<SupabaseFilter>(data.filters, MAX_FILTERS, (item) => ({
            column: text(item.column).trim(),
            operator: pick(FILTER_OPERATORS.map((operator) => operator.value), item.operator, "eq"),
            value: text(item.value),
        })),
        orderBy: text(data.orderBy).trim(),
        descending: data.descending === true,
        limit: typeof data.limit === "number" ? String(data.limit) : "limit" in data ? text(data.limit).trim() : DEFAULT_SUPABASE.limit,
        offset: typeof data.offset === "number" ? String(data.offset) : text(data.offset).trim(),
        valuesFrom: data.valuesFrom === "variable" ? "variable" : "fields",
        values: readRows<FieldRow>(data.values, MAX_FIELDS, (item) => ({
            name: text(item.name).trim(),
            value: text(item.value),
            type: pick(FIELD_TYPES.map((type) => type.value), item.type, "auto"),
        })),
        valuesVariable: text(data.valuesVariable).trim(),
        onConflict: text(data.onConflict).trim(),
        ifExists: data.ifExists === "skip" ? "skip" : "update",
        returnRows: data.returnRows !== false,
        functionName: text(data.functionName).trim(),
    }
}

export const blankFilter = (id: string): SupabaseFilter => ({ id, column: "", operator: "eq", value: "" })
export const blankField = (id: string): FieldRow => ({ id, name: "", value: "", type: "auto" })

/** The kinds of action, so the dialog and the checks ask the same questions. */
export const usesFilters = (action: SupabaseAction) => action === "select" || action === "update" || action === "delete"
export const usesValues = (action: SupabaseAction) => action === "insert" || action === "update" || action === "upsert" || action === "rpc"
export const writesRows = (action: SupabaseAction) => action === "insert" || action === "update" || action === "upsert" || action === "delete"
/** A step that adds without looking first: doing it twice adds twice (a function may do anything), so it is not tried again when it may have gone through. */
export const isRepeatUnsafe = (action: SupabaseAction) => action === "insert" || action === "rpc"

/** The names the dialog and the run use for an input. Row fields are keyed by the row's id. */
export const filterField = (id: string, part: "column" | "value") => `filter:${id}:${part}`
export const valueField = (id: string, part: "name" | "value") => `value:${id}:${part}`

export type SupabaseProblem = { field: string; message: string }

const NUMBER_HINT = "Enter a number, like 5 or 2.5, or a variable."

/** What is wrong with a typed-in column value, or undefined. Variables are only known during a run, so they are skipped. */
function literalProblem(row: FieldRow): string | undefined {
    if (row.type === "null") return undefined
    if (row.value.length > MAX_VALUE_LENGTH) return `That is too long. Keep it under ${MAX_VALUE_LENGTH.toLocaleString()} characters, or put the text in a variable.`
    const value = row.value.trim()
    if (row.type === "auto" || row.type === "text") return undefined
    if (!value) {
        return row.type === "number" ? NUMBER_HINT : row.type === "boolean" ? "Enter yes or no, or a variable." : "Enter a list or an object, like [1, 2] or {\"name\": \"Ada\"}, or a variable."
    }
    if (HAS_VARIABLE.test(value)) return undefined
    if (row.type === "number") return parseNumber(value) === null ? NUMBER_HINT : undefined
    if (row.type === "boolean") return parseYesNo(value) === null ? "Enter yes or no (true or false), or a variable." : undefined
    try {
        JSON.parse(value)
        return undefined
    } catch {
        return "That isn't valid JSON. A list looks like [1, 2] and an object like {\"name\": \"Ada\"}."
    }
}

/** A column list like "id, email": every one a plain column name. */
const columnListProblem = (list: string): string | undefined => {
    const names = list.split(",").map((name) => name.trim())
    if (names.some((name) => !FILTER_COLUMN.test(name))) return "Name the columns, separated by commas, like id, email."
    return undefined
}

/** The first thing wrong with a step's settings, or null. Used by the dialog and by the run. */
export function supabaseProblem(data: SupabaseData): SupabaseProblem | null {
    const problem = (field: string, message: string) => ({ field, message })
    const name = resultNameProblem(data.variableName)
    if (name) return problem("variableName", name)
    if (!data.credentialId) return problem("credentialId", "Choose the Supabase project to use.")

    if (data.action === "rpc") {
        if (!data.functionName) return problem("functionName", "Enter the name of the function to run.")
        if (!IDENTIFIER.test(data.functionName)) return problem("functionName", IDENTIFIER_HINT)
    } else {
        if (!data.table) return problem("table", "Enter the table's name.")
        if (!IDENTIFIER.test(data.table)) return problem("table", IDENTIFIER_HINT)
    }
    if (data.schema && !IDENTIFIER.test(data.schema)) return problem("schema", IDENTIFIER_HINT)

    if (usesFilters(data.action)) {
        for (const filter of data.filters) {
            if (!filter.column) return problem(filterField(filter.id, "column"), "Name the column to compare.")
            if (!FILTER_COLUMN.test(filter.column)) return problem(filterField(filter.id, "column"), "A column name has letters, numbers and underscores, like created_at. A field inside a JSON column is written like data->>city.")
            if (operatorInfo(filter.operator).needsValue) {
                if (!filter.value.trim()) return problem(filterField(filter.id, "value"), "Enter the value to compare with, or a {{variable}}.")
                if (filter.value.length > 1000) return problem(filterField(filter.id, "value"), "That is too long. Keep it under 1,000 characters.")
            }
        }
        if ((data.action === "update" || data.action === "delete") && !data.filters.length) {
            return problem("filters", `Add a filter. Without one, "${data.action === "update" ? "Update rows" : "Delete rows"}" would change every row in the table.`)
        }
    }

    if (data.action === "select") {
        if (data.columns) {
            if (!SELECT_LIST.test(data.columns)) return problem("columns", "Name the columns, separated by commas, like id, title, company. Leave it empty for all of them.")
        }
        if (data.orderBy && !FILTER_COLUMN.test(data.orderBy)) return problem("orderBy", "Name one column to put the rows in order by, like created_at.")
        if (data.limit && !HAS_VARIABLE.test(data.limit)) {
            const limit = /^\d{1,4}$/.test(data.limit) ? Number(data.limit) : 0
            if (limit < 1 || limit > MAX_ROWS) return problem("limit", `Enter a number from 1 to ${MAX_ROWS.toLocaleString()}, or leave it empty for ${DEFAULT_LIMIT}.`)
        }
        if (data.offset && !HAS_VARIABLE.test(data.offset) && !/^\d{1,7}$/.test(data.offset)) return problem("offset", "Enter how many rows to skip, like 0 or 100.")
    }

    if (data.action === "upsert" && data.onConflict) {
        const listed = columnListProblem(data.onConflict)
        if (listed) return problem("onConflict", "Name the columns that identify a row, separated by commas, like email. Leave it empty to use the table's primary key.")
    }

    if (usesValues(data.action)) {
        if (data.valuesFrom === "variable") {
            if (!WHOLE_VARIABLE.test(data.valuesVariable)) {
                const many = data.action === "insert" || data.action === "upsert"
                return problem("valuesVariable", `Insert one variable that holds ${many ? "a row, or a list of rows" : data.action === "rpc" ? "the function's arguments" : "the new values"}, like {{item}}.`)
            }
        } else {
            const seen = new Set<string>()
            for (const row of data.values) {
                const column = row.name.trim()
                if (!column) return problem(valueField(row.id, "name"), data.action === "rpc" ? "Name the argument." : "Name the column.")
                if (!COLUMN_NAME.test(column)) return problem(valueField(row.id, "name"), data.action === "rpc" ? "An argument's name has letters, numbers and underscores, like job_id." : "A column name has letters, numbers and underscores, like first_name.")
                if (seen.has(column)) return problem(valueField(row.id, "name"), `${column} is listed twice.`)
                seen.add(column)
                const invalid = literalProblem(row)
                if (invalid) return problem(valueField(row.id, "value"), invalid)
            }
            if (!data.values.length && data.action !== "rpc") {
                return problem("values", data.action === "update" ? "Add at least one column to change." : "Add at least one column to save.")
            }
        }
    }
    return null
}

/** What later steps can read from the result. */
export const supabaseFields = (action: SupabaseAction): [path: string, description: string][] => {
    const rows: [string, string][] = [
        ["rows", action === "delete" ? "The rows that were deleted, as a list" : action === "select" ? "The rows, as a list. Use it in a For each step." : "The rows that were saved, as a list"],
        ["row", "The first row (or nothing, when there are none)"],
        ["count", "How many rows came back"],
    ]
    return action === "rpc" ? [["result", "Whatever the function returned: a list, an object or a single value"], ...rows] : rows
}

const TABLE_VERBS: Record<Exclude<SupabaseAction, "rpc">, string> = {
    select: "Get rows from",
    insert: "Add rows to",
    update: "Update",
    upsert: "Add or update in",
    delete: "Delete from",
}

/** The line under the step on the canvas. */
export function describeSupabase(data: SupabaseData) {
    if (supabaseProblem(data)) return "Double-click to set up"
    return data.action === "rpc" ? `Run ${preview(data.functionName)}` : `${TABLE_VERBS[data.action]} ${preview(data.table)}`
}
