import { clip } from "@/features/chat/failure"
import type { SupabaseCall } from "@/features/databases/supabase"
import type { WorkflowContext } from "@/features/executions/types"
import { WHOLE_VARIABLE } from "../for-each/config"
import { toText } from "../if-else/evaluate"
import { readAsType, render, resolveTemplate } from "../modify/apply"
import {
    DEFAULT_LIMIT, MAX_BODY_BYTES, MAX_ROWS, operatorInfo, usesFilters, writesRows,
    type FieldRow, type SupabaseAction, type SupabaseData, type SupabaseFilter,
} from "./config"

/**
 * Turns a Supabase step's settings and the run's data into one request to the project's REST API. This is pure:
 * nothing is sent here, so every rule below can be checked on its own. Written up in
 * documentation/SUPABASE_AND_REDIS_NODES.md.
 *
 * - A table, schema, function and column are fixed words, never filled in from the run, so the data can't choose
 *   what is read or written.
 * - Every value is sent as a separate piece of the request (a query part or a JSON field), never joined into text
 *   that Supabase then reads as a query, so a value can't change what the request means.
 * - A filter with no value fails instead of matching "nothing", and "Update rows" and "Delete rows" need a filter,
 *   so a variable that came out empty can't change every row.
 */

/** A setting that can't be turned into a request. The message says which, in words for the person who built the workflow. */
export class PlanError extends Error {
    constructor(message: string) {
        super(message)
        this.name = "PlanError"
    }
}

export type SupabasePlan = {
    /** What the history records for the step. Never holds a key. */
    summary: Record<string, unknown>
    /** The request to send; null when there is nothing to do (an empty list of rows to add). */
    call: SupabaseCall | null
}

const MAX_URL_BYTES = 7000
const MAX_KEYS_PER_ROW = 200
const SECRET_NAME = /pass(?:word|wd)?|secret|token|api[_-]?key|authorization|credential|private/i

const fail = (message: string): never => {
    throw new PlanError(message)
}

const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value)

/** Filled-in text, for a setting with {{variables}} in it. */
function fill(template: string, context: WorkflowContext, what: string): string {
    try {
        return render(template, context)
    } catch (error) {
        const reason = error instanceof Error ? error.message.split("\n")[0] : ""
        return fail(`A {{variable}} in ${what} could not be read. ${reason}`.trim())
    }
}

/* Filters. */

/** A value in `like`: the characters that mean something there stand for themselves. */
const likeText = (value: string) => value.replace(/[\\%_]/g, "\\$&")

/** One item of `in.(...)`: quoted when it holds anything that would end the item or the list early. */
const listItem = (value: string) => (/^[\w.@+-]+$/.test(value) ? value : `"${value.replace(/[\\"]/g, "\\$&")}"`)

function filterItems(filter: SupabaseFilter, context: WorkflowContext, where: string): string[] {
    const single = WHOLE_VARIABLE.test(filter.value) ? resolveTemplate(filter.value, context, fail) : undefined
    if (Array.isArray(single)) {
        if (single.length > MAX_ROWS) fail(`${where}: the list has ${single.length.toLocaleString()} values; up to ${MAX_ROWS.toLocaleString()} fit in one filter.`)
        return single.map((item) => toText(item))
    }
    const text = single !== undefined ? toText(single) : fill(filter.value, context, where)
    return text.split(",").map((item) => item.trim()).filter(Boolean)
}

/** The query part for one filter: [column, "operator.value"]. */
function filterPart(filter: SupabaseFilter, index: number, context: WorkflowContext): [string, string] {
    const where = `Filter ${index + 1} (${filter.column})`
    const column = filter.column
    if (!operatorInfo(filter.operator).needsValue) return [column, filter.operator === "null" ? "is.null" : "not.is.null"]

    if (filter.operator === "in") {
        // An empty list matches nothing, which is what "is one of nothing" means.
        return [column, `in.(${filterItems(filter, context, where).map(listItem).join(",")})`]
    }

    const raw = WHOLE_VARIABLE.test(filter.value) ? resolveTemplate(filter.value, context, fail) : fill(filter.value, context, where)
    if (Array.isArray(raw) || isObject(raw)) {
        return fail(`${where} was given a ${Array.isArray(raw) ? "list" : "set of fields"}, not a single value. Use "is one of" to match a list.`)
    }
    const value = toText(raw)
    if (!value.trim()) {
        return fail(`${where} has no value: a variable in it was empty. The step stopped, because a filter with no value would match the wrong rows.`)
    }
    switch (filter.operator) {
        case "contains":
            // A "*" in the text is turned into "%" by Supabase and could not be searched for; "_" matches any one character, "*" included.
            return [column, `ilike.*${likeText(value).replace(/\*/g, "_")}*`]
        case "starts":
            return [column, `ilike.${likeText(value).replace(/\*/g, "_")}*`]
        case "pattern":
            return [column, `ilike.${likeText(value)}`]
        default:
            return [column, `${filter.operator}.${value}`]
    }
}

/** A count from a setting that may hold a variable, like the limit. */
function whole(template: string, fallback: number, min: number, max: number, what: string, context: WorkflowContext): number {
    if (!template.trim()) return fallback
    const text = fill(template, context, what).trim()
    if (!/^\d{1,7}$/.test(text)) return fail(`${what} must be a whole number${text ? `, and it is "${clip(text, 30)}"` : ", and it is empty"}.`)
    const number = Number(text)
    if (number < min || number > max) return fail(`${what} must be from ${min.toLocaleString()} to ${max.toLocaleString()}, and it is ${number.toLocaleString()}.`)
    return number
}

/* Values. */

/** One column's value. A variable that has no value is saved as empty (NULL), not as the word "undefined" or as empty text. */
function fieldValue(row: FieldRow, context: WorkflowContext): unknown {
    const bad = (message: string): never => fail(`${row.name.trim()}: ${message}`)
    if (row.type === "null") return null
    const raw = resolveTemplate(row.value, context, bad)
    if (row.type === "auto" && (raw === undefined || raw === null) && WHOLE_VARIABLE.test(row.value)) return null
    return readAsType(raw, row.type, bad)
}

/** The columns of one row, typed in. */
const fieldsObject = (rows: FieldRow[], context: WorkflowContext) =>
    Object.fromEntries(rows.map((row) => [row.name.trim(), fieldValue(row, context)]))

/** A row from a variable: its own copy, with plain fields. */
function plainRow(value: unknown, where: string): Record<string, unknown> {
    if (!isObject(value)) return fail(`${where} is ${Array.isArray(value) ? "a list" : typeof value === "string" ? "text" : value === null || value === undefined ? "empty" : "not a row"}. A row is a set of fields, like {"title": "…"}.`)
    const entries = Object.entries(value)
    if (entries.length > MAX_KEYS_PER_ROW) fail(`${where} has ${entries.length} fields; up to ${MAX_KEYS_PER_ROW} are allowed.`)
    return Object.fromEntries(entries)
}

/** The name of the variable in a setting like {{item}}, for messages. */
const nameOf = (template: string) => template.trim().replace(/^\{\{\s*|\s*\}\}$/g, "")

/** What a variable holds, as one row: the values to change, or a function's arguments. */
function variableRow(template: string, context: WorkflowContext, what: string): Record<string, unknown> {
    const raw = resolveTemplate(template, context, fail)
    const name = nameOf(template)
    if (raw === undefined || raw === null) return fail(`${name} has no value. It has to hold ${what}.`)
    if (Array.isArray(raw)) return fail(`${name} is a list. This step needs ${what}, not a list.`)
    return plainRow(raw, name)
}

/** What a variable holds, as rows: a list of rows, or one row. */
function variableRows(template: string, context: WorkflowContext): Record<string, unknown>[] {
    const raw = resolveTemplate(template, context, fail)
    const name = nameOf(template)
    if (raw === undefined || raw === null) return fail(`${name} has no value. It has to hold a row, or a list of rows.`)
    if (!Array.isArray(raw)) return [plainRow(raw, name)]
    if (raw.length > MAX_ROWS) return fail(`${name} has ${raw.length.toLocaleString()} rows; up to ${MAX_ROWS.toLocaleString()} are saved in one step. Use a For each step for more.`)
    return raw.map((item, index) => plainRow(item, `Row ${index + 1} of ${name}`))
}

const sizeOf = (body: unknown) => JSON.stringify(body)?.length ?? 0

/* The summary the history shows. */

const showValue = (value: unknown) => clip(toText(value).replace(/\s+/g, " "), 60)

const showRow = (row: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(row).slice(0, 20).map(([name, value]) => [name, SECRET_NAME.test(name) ? "•••" : showValue(value)]))

const OPERATOR_SYMBOL: Record<string, string> = { eq: "=", neq: "≠", gt: ">", gte: "≥", lt: "<", lte: "≤", contains: "contains", starts: "starts with", pattern: "matches", in: "is one of", null: "is empty", notnull: "is not empty" }

function showFilters(filters: SupabaseFilter[], parts: [string, string][]) {
    return filters.map((filter, index) => {
        const value = parts[index][1]
        const shown = operatorInfo(filter.operator).needsValue ? ` ${clip(value.slice(value.indexOf(".") + 1), 60)}` : ""
        return `${filter.column} ${OPERATOR_SYMBOL[filter.operator]}${SECRET_NAME.test(filter.column) ? " •••" : shown}`
    })
}

/** Builds the request for a step. Throws PlanError when a setting or a value can't be used. */
export function planSupabase(data: SupabaseData, context: WorkflowContext): SupabasePlan {
    const action: SupabaseAction = data.action
    const schema = data.schema === "public" ? "" : data.schema
    const filterParts = usesFilters(action) ? data.filters.map((filter, index) => filterPart(filter, index, context)) : []
    const summary: Record<string, unknown> = {
        action,
        ...(action === "rpc" ? { function: data.functionName } : { table: data.table }),
        ...(schema ? { schema } : {}),
    }
    if (filterParts.length) summary.filters = showFilters(data.filters, filterParts)

    const call = (method: SupabaseCall["method"], path: string, extra: Partial<SupabaseCall> = {}): SupabaseCall => ({
        method, path, schema, query: [], prefer: [], ...extra,
    })
    const returning = writesRows(action) && !data.returnRows ? "return=minimal" : "return=representation"

    const checkUrl = (query: [string, string][]) => {
        const size = query.reduce((total, [name, value]) => total + encodeURIComponent(name).length + encodeURIComponent(value).length + 2, 0)
        if (size > MAX_URL_BYTES) fail(`The filters are too long to send (${size.toLocaleString()} characters). Use fewer values, or split the work into several steps.`)
    }
    const checkBody = (body: unknown) => {
        const size = sizeOf(body)
        if (size > MAX_BODY_BYTES) fail(`The data to save is ${Math.round(size / 1024).toLocaleString()} KB; up to ${MAX_BODY_BYTES / 1024 / 1024} MB are sent in one step. Use a For each step to send it in parts.`)
    }

    if (action === "select") {
        const limit = whole(data.limit, DEFAULT_LIMIT, 1, MAX_ROWS, "The limit", context)
        const offset = whole(data.offset, 0, 0, 10_000_000, "The number of rows to skip", context)
        const columns = data.columns.replace(/\s+/g, "")
        const query: [string, string][] = [
            ...(columns && columns !== "*" ? [["select", columns] as [string, string]] : []),
            ...filterParts,
            ...(data.orderBy ? [["order", `${data.orderBy}.${data.descending ? "desc" : "asc"}`] as [string, string]] : []),
            ["limit", String(limit)],
            ...(offset ? [["offset", String(offset)] as [string, string]] : []),
        ]
        checkUrl(query)
        Object.assign(summary, { ...(columns ? { columns } : {}), ...(data.orderBy ? { orderBy: `${data.orderBy} ${data.descending ? "newest first" : "oldest first"}` } : {}), limit, ...(offset ? { skip: offset } : {}) })
        return { summary, call: call("GET", `/rest/v1/${data.table}`, { query }) }
    }

    if (action === "delete") {
        checkUrl(filterParts)
        return { summary, call: call("DELETE", `/rest/v1/${data.table}`, { query: filterParts, prefer: [returning] }) }
    }

    if (action === "rpc") {
        const body = data.valuesFrom === "variable" ? variableRow(data.valuesVariable, context, "the function's arguments") : fieldsObject(data.values, context)
        checkBody(body)
        summary.arguments = showRow(body)
        return { summary, call: call("POST", `/rest/v1/rpc/${data.functionName}`, { body }) }
    }

    if (action === "update") {
        const body = data.valuesFrom === "variable" ? variableRow(data.valuesVariable, context, "the new values of one row") : fieldsObject(data.values, context)
        if (!Object.keys(body).length) fail("There is nothing to change: no columns have a value.")
        checkUrl(filterParts)
        checkBody(body)
        summary.set = showRow(body)
        return { summary, call: call("PATCH", `/rest/v1/${data.table}`, { query: filterParts, body, prefer: [returning] }) }
    }

    // insert and upsert: one row, or a list of rows
    const list = data.valuesFrom === "variable" ? variableRows(data.valuesVariable, context) : [fieldsObject(data.values, context)]
    summary.rows = list.length
    if (list.length === 1) summary.values = showRow(list[0])
    else if (list.length) summary.columns = [...new Set(list.flatMap((row) => Object.keys(row)))].slice(0, 30)
    if (!list.length) return { summary: { ...summary, note: "There were no rows to save, so nothing was sent." }, call: null }
    if (list.every((row) => !Object.keys(row).length)) fail("There is nothing to save: no columns have a value.")
    const rows = list.length === 1 ? list[0] : list
    checkBody(rows)

    if (action === "upsert") {
        const conflict = data.onConflict.replace(/\s*,\s*/g, ",").trim()
        const query: [string, string][] = conflict ? [["on_conflict", conflict]] : []
        summary.ifExists = data.ifExists === "update" ? "update the row" : "leave the row as it is"
        if (conflict) summary.matchOn = conflict
        const prefer = [data.ifExists === "update" ? "resolution=merge-duplicates" : "resolution=ignore-duplicates", returning, "missing=default"]
        return { summary, call: call("POST", `/rest/v1/${data.table}`, { query, body: rows, prefer }) }
    }
    return { summary, call: call("POST", `/rest/v1/${data.table}`, { body: rows, prefer: [returning, "missing=default"] }) }
}

/** What later steps can read: rows, the first row, how many, and a function's own result. */
export function shapeResult(data: SupabaseData, answer: unknown) {
    const hasRows = !writesRows(data.action) || data.returnRows
    const rows = Array.isArray(answer) ? answer : answer !== null && answer !== undefined && typeof answer === "object" ? [answer] : []
    const result = {
        rows: hasRows ? rows : [],
        row: hasRows ? (rows[0] ?? null) : null,
        count: hasRows ? rows.length : null,
    }
    return data.action === "rpc" ? { result: answer ?? null, ...result } : result
}

/** The result of a step that had nothing to do. */
export const emptyResult = (data: SupabaseData) => shapeResult(data, [])
