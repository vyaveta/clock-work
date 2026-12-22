import { parseNumber } from "../if-else/config"
import { toText } from "../if-else/evaluate"
import { parseYesNo } from "../modify/config"
import { operatorInfo, parseNotionId, type NotionOperator } from "./config"

/**
 * Between the run's values and Notion's shapes: what a property or a filter is sent as, and what a page
 * looks like to later steps. This is pure, so every rule can be checked on its own. The property types and
 * their filters follow Notion's API version in client.ts.
 */

/** A setting or a value that can't be sent to Notion. The message is for the person who built the workflow. */
export class NotionInputError extends Error {
    constructor(message: string) {
        super(message)
        this.name = "NotionInputError"
    }
}

const fail = (message: string): never => {
    throw new NotionInputError(message)
}

type Json = Record<string, unknown>
const asObject = (value: unknown): Json => (value && typeof value === "object" && !Array.isArray(value) ? value as Json : {})
const asList = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
const asText = (value: unknown) => (typeof value === "string" ? value : "")

const clip = (value: string, max: number) => (value.length > max ? `${value.slice(0, max)}…` : value)
const shown = (value: unknown) => `"${clip(toText(value).trim(), 60)}"`

/** A database's property, as Notion's schema (or a page's own properties) names it. */
export type SchemaProperty = {
    name: string
    id: string
    type: string
    /** For a status property: its options, which Notion does not add to by itself. */
    options?: string[]
}

export function readSchema(properties: unknown): SchemaProperty[] {
    return Object.entries(asObject(properties)).map(([name, raw]) => {
        const property = asObject(raw)
        const type = asText(property.type)
        const options = type === "status" ? asList(asObject(property.status).options).map((option) => asText(asObject(option).name)).filter(Boolean) : undefined
        return { name, id: asText(property.id), type, ...(options?.length ? { options } : {}) }
    })
}

const names = (schema: SchemaProperty[]) => clip(schema.map((property) => property.name).join(", "), 300)

/** The property a setting names: exactly, or in another letter case, or by its ID. */
export function findProperty(schema: SchemaProperty[], name: string, where = "this database"): SchemaProperty {
    const wanted = name.trim()
    const lower = wanted.toLowerCase()
    const matches = schema.filter((property) => property.name.toLowerCase() === lower)
    const found = schema.find((property) => property.name === wanted) ?? (matches.length === 1 ? matches[0] : undefined) ?? schema.find((property) => property.id === wanted)
    return found ?? fail(`There is no property called "${clip(wanted, 60)}" in ${where}. It has: ${names(schema) || "none"}.`)
}

/* ---------------------------------- writing ---------------------------------- */

/** Notion takes 2,000 characters in one piece of text, and 100 pieces in one property. */
export const MAX_TEXT_PIECE = 2000
export const MAX_TEXT_PIECES = 100

/** Text as Notion's rich text, cut into pieces it accepts without splitting a character in two. */
export function richText(text: string, what = "That text") {
    const pieces: { type: "text"; text: { content: string } }[] = []
    for (let start = 0; start < text.length;) {
        let end = Math.min(start + MAX_TEXT_PIECE, text.length)
        // A character outside the basic plane is two units; keep them together.
        if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1])) end -= 1
        pieces.push({ type: "text", text: { content: text.slice(start, end) } })
        start = end
        if (pieces.length > MAX_TEXT_PIECES) fail(`${what} is too long: Notion holds up to ${(MAX_TEXT_PIECE * MAX_TEXT_PIECES).toLocaleString()} characters in one property.`)
    }
    return pieces
}

const MAX_ITEMS = 100

/** What an item of a list means: its own text, or the field `key` when it is an object (a Notion result). */
const itemText = (item: unknown, key: "id" | "name") => {
    const object = asObject(item)
    return toText(object[key] ?? object.id ?? item).trim()
}

/** "a, b", one per line, a JSON list, or a list or a result from an earlier step. */
export function toList(raw: unknown, key: "id" | "name" = "name"): string[] {
    let items: unknown[] | null = Array.isArray(raw) ? raw : raw && typeof raw === "object" ? [raw] : null
    const text = items ? "" : toText(raw).trim()
    if (!items && text.startsWith("[")) {
        try {
            const parsed: unknown = JSON.parse(text)
            if (Array.isArray(parsed)) items = parsed
        } catch {
            // Not a JSON list after all: it is split below.
        }
    }
    const list = (items ?? text.split(/[,\n]/)).map((item) => itemText(item, key)).filter(Boolean)
    return [...new Set(list)]
}

const limited = (list: string[], name: string) => (list.length > MAX_ITEMS ? fail(`${name} was given ${list.length} values, and Notion takes up to ${MAX_ITEMS}.`) : list)

const optionName = (value: string, name: string) => {
    if (value.includes(",")) fail(`${name} can't use ${shown(value)}: an option's name can't have a comma in it.`)
    if (value.length > 100) fail(`${name}: ${shown(value)} is longer than an option's name can be (100 characters).`)
    return value
}

/** The status option a value means, in Notion's own spelling. Notion does not make new status options. */
const statusName = (property: SchemaProperty, value: string) => {
    if (!property.options) return value
    const match = property.options.find((option) => option === value) ?? property.options.find((option) => option.toLowerCase() === value.toLowerCase())
    return match ?? fail(`${property.name} has no option called ${shown(value)}. Its options are: ${clip(property.options.join(", "), 200)}.`)
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/
const ISO_TIME = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?)\s?(Z|[+-]\d{2}:?\d{2})?$/i

const realDay = (day: string) => {
    const time = Date.parse(`${day}T00:00:00Z`)
    return !Number.isNaN(time) && new Date(time).toISOString().startsWith(day)
}

/** A date as Notion takes it (2026-12-31, or with a time), from that, or from a Unix timestamp. */
export function toNotionDate(raw: unknown): string | null {
    const value = typeof raw === "number" ? String(raw) : toText(raw).trim()
    // 10 digits are Unix seconds, 13 are milliseconds, like a Schedule trigger's time.
    if (/^\d{10}$|^\d{13}$/.test(value)) return new Date(value.length === 10 ? Number(value) * 1000 : Number(value)).toISOString()
    if (ISO_DAY.test(value)) return realDay(value) ? value : null
    const time = ISO_TIME.exec(value)
    if (!time || !realDay(time[1])) return null
    // "+0530" is written "+05:30".
    const zone = (time[3] ?? "").toUpperCase().replace(/^([+-]\d{2})(\d{2})$/, "$1:$2")
    const iso = `${time[1]}T${time[2]}${zone}`
    return Number.isNaN(Date.parse(iso)) ? null : iso
}

/** A date, or a range: "2026-01-05/2026-01-09", "… to …" or an object with start and end. */
export function toDateValue(raw: unknown): { start: string; end?: string } | null {
    const object = asObject(raw)
    const parts = object.start !== undefined
        ? [object.start, ...(object.end ? [object.end] : [])]
        : typeof raw === "number" ? [raw] : toText(raw).split(/\s*(?:→|->|\/|\sto\s)\s*/i)
    if (parts.length < 1 || parts.length > 2) return null
    const [start, end] = parts.map(toNotionDate)
    if (!start || (parts.length === 2 && !end)) return null
    return end ? { start, end } : { start }
}

const NEEDS: Record<string, string> = {
    formula: "a formula", rollup: "a rollup", unique_id: "an ID", created_time: "the time it was made", created_by: "who made it",
    last_edited_time: "the time it was changed", last_edited_by: "who changed it", button: "a button", verification: "a verification", place: "a place",
}

const readOnly = (property: SchemaProperty) =>
    fail(`${property.name} is ${NEEDS[property.type] ?? `a ${property.type} property`}, which this step can't set. Remove it from the step.`)

/** What Notion is sent to give a property the value in `raw`. */
export function propertyValue(property: SchemaProperty, raw: unknown): Json {
    const name = property.name
    const text = () => toText(raw).trim()
    const short = (max: number) => {
        const value = text()
        return value.length > max ? fail(`${name} is too long: Notion holds up to ${max.toLocaleString()} characters there.`) : value
    }
    switch (property.type) {
        case "title": return { title: richText(toText(raw), name) }
        case "rich_text": return { rich_text: richText(toText(raw), name) }
        case "number": {
            const number = typeof raw === "number" ? raw : parseNumber(toText(raw))
            return { number: number !== null && Number.isFinite(number) ? number : fail(`${name} needs a number, and it was given ${shown(raw)}.`) }
        }
        case "checkbox": return { checkbox: parseYesNo(raw) ?? fail(`${name} needs yes or no, and it was given ${shown(raw)}.`) }
        case "select": return { select: { name: optionName(text(), name) } }
        case "status": return { status: { name: statusName(property, text()) } }
        case "multi_select": return { multi_select: limited(toList(raw), name).map((value) => ({ name: optionName(value, name) })) }
        case "date": return { date: toDateValue(raw) ?? fail(`${name} needs a date like 2026-12-31 or 2026-12-31T14:30, and it was given ${shown(raw)}. A range is written start/end.`) }
        case "url": return { url: short(2000) }
        case "email": return { email: short(200) }
        case "phone_number": return { phone_number: short(200) }
        case "relation": return {
            relation: limited(toList(raw, "id"), name).map((value) => ({
                id: parseNotionId(value, "page") ?? fail(`${name} links to pages, so it needs page links or IDs, and ${shown(value)} isn't one.`),
            })),
        }
        case "people": return {
            people: limited(toList(raw, "id"), name).map((value) => ({
                object: "user",
                id: parseNotionId(value, "page") ?? fail(`${name} needs Notion user IDs, and ${shown(value)} isn't one. A name or an email address can't be used.`),
            })),
        }
        case "files": return {
            files: limited(toList(raw, "id"), name).map((url) => {
                if (!/^https?:\/\/\S+$/i.test(url) || url.length > 2000) fail(`${name} needs web addresses of files, and ${shown(url)} isn't one.`)
                const last = url.split(/[?#]/)[0].split("/").filter(Boolean).at(-1) ?? "file"
                return { name: last.slice(0, 100), type: "external", external: { url } }
            }),
        }
        default: return readOnly(property)
    }
}

/** What empties a property. */
export function clearedValue(property: SchemaProperty): Json {
    switch (property.type) {
        case "number": case "select": case "status": case "date": case "url": case "email": case "phone_number": return { [property.type]: null }
        case "title": case "rich_text": case "multi_select": case "relation": case "people": case "files": return { [property.type]: [] }
        case "checkbox": return { checkbox: false }
        default: return readOnly(property)
    }
}

/* ---------------------------------- filters and order ---------------------------------- */

const TEXT: NotionOperator[] = ["equals", "does_not_equal", "contains", "does_not_contain", "starts_with", "ends_with", "is_empty", "is_not_empty"]
const NUMBER: NotionOperator[] = ["equals", "does_not_equal", "greater_than", "greater_than_or_equal_to", "less_than", "less_than_or_equal_to", "is_empty", "is_not_empty"]
const CHOICE: NotionOperator[] = ["equals", "does_not_equal", "is_empty", "is_not_empty"]
const MANY: NotionOperator[] = ["contains", "does_not_contain", "is_empty", "is_not_empty"]
const DATE: NotionOperator[] = ["equals", "before", "after", "on_or_before", "on_or_after", "is_empty", "is_not_empty"]

const OPERATORS_BY_TYPE: Record<string, NotionOperator[]> = {
    title: TEXT, rich_text: TEXT, url: TEXT, email: TEXT, phone_number: TEXT,
    number: NUMBER, unique_id: NUMBER, checkbox: ["equals", "does_not_equal"],
    select: CHOICE, status: CHOICE, multi_select: MANY, people: MANY, relation: MANY,
    files: ["is_empty", "is_not_empty"], date: DATE, created_time: DATE, last_edited_time: DATE,
}

const RELATIVE_DAYS = new Set(["today", "tomorrow", "yesterday", "one_week_ago", "one_week_from_now", "one_month_ago", "one_month_from_now"])

/** The value a filter compares with, in the property's own type. */
function filterValue(property: SchemaProperty, raw: unknown): unknown {
    const name = property.name
    switch (property.type) {
        case "number": case "unique_id":
            return (typeof raw === "number" ? raw : parseNumber(toText(raw))) ?? fail(`The filter on ${name} needs a number, and it was given ${shown(raw)}.`)
        case "checkbox": return parseYesNo(raw) ?? fail(`The filter on ${name} needs yes or no, and it was given ${shown(raw)}.`)
        case "date": case "created_time": case "last_edited_time": {
            const word = toText(raw).trim().toLowerCase().replace(/\s+/g, "_")
            if (RELATIVE_DAYS.has(word)) return word
            return toNotionDate(raw) ?? fail(`The filter on ${name} needs a date like 2026-12-31, or today, tomorrow, one week ago, and it was given ${shown(raw)}.`)
        }
        case "status": return statusName(property, toText(raw).trim())
        case "relation": case "people":
            return parseNotionId(toText(asObject(raw).id ?? raw).trim(), "page") ?? fail(`The filter on ${name} needs ${property.type === "people" ? "a Notion user ID" : "a page's link or ID"}, and it was given ${shown(raw)}.`)
        default: return toText(raw)
    }
}

/** One condition of a database query. */
export function buildFilter(property: SchemaProperty, operator: NotionOperator, raw: unknown): Json {
    const allowed = OPERATORS_BY_TYPE[property.type]
    if (!allowed) fail(`${property.name} is ${NEEDS[property.type] ?? `a ${property.type} property`}, which this step can't filter on.`)
    if (!allowed.includes(operator)) {
        fail(`${property.name} can't be compared with "${operatorInfo(operator).label}". It can use: ${allowed.map((item) => operatorInfo(item).label).join(", ")}.`)
    }
    const condition = { [operator]: operatorInfo(operator).needsValue ? filterValue(property, raw) : true }
    if (property.type === "created_time" || property.type === "last_edited_time") {
        return { timestamp: property.type, [property.type]: condition }
    }
    return { property: property.name, [property.type]: condition }
}

/** The order to ask for: a property, or the time an item was made or changed. */
export function buildSort(schema: SchemaProperty[], sortBy: string, direction: "ascending" | "descending"): Json | null {
    const wanted = sortBy.trim()
    if (!wanted) return null
    const lower = wanted.toLowerCase().replace(/\s+/g, "_")
    const named = schema.some((property) => property.name.toLowerCase() === wanted.toLowerCase())
    if (!named && (lower === "created_time" || lower === "last_edited_time")) return { timestamp: lower, direction }
    return { property: findProperty(schema, wanted).name, direction }
}

/* ---------------------------------- reading ---------------------------------- */

export const plainText = (value: unknown) => asList(value).map((piece) => asText(asObject(piece).plain_text)).join("")

const person = (value: unknown) => {
    const user = asObject(value)
    return asText(user.name) || asText(user.id) || null
}

const day = (value: unknown) => {
    const date = asObject(value)
    const start = asText(date.start)
    return start ? (date.end ? `${start}/${asText(date.end)}` : start) : null
}

const fileUrl = (value: unknown) => {
    const file = asObject(value)
    return asText(asObject(file.external).url) || asText(asObject(file.file).url)
}

/** A property's value as later steps read it: text, a number, yes or no, a list, or null. */
export function readProperty(raw: unknown): unknown {
    const property = asObject(raw)
    const type = asText(property.type)
    const value = property[type]
    switch (type) {
        case "title": case "rich_text": return plainText(value)
        case "number": return typeof value === "number" ? value : null
        case "checkbox": return value === true
        case "select": case "status": return asText(asObject(value).name) || null
        case "multi_select": return asList(value).map((option) => asText(asObject(option).name))
        case "date": return day(value)
        case "url": case "email": case "phone_number": case "created_time": case "last_edited_time": return asText(value) || null
        case "people": return asList(value).map(person)
        case "created_by": case "last_edited_by": return person(value)
        case "relation": return asList(value).map((item) => asText(asObject(item).id))
        case "files": return asList(value).map(fileUrl).filter(Boolean)
        case "formula": {
            const formula = asObject(value)
            const kind = asText(formula.type)
            return kind === "date" ? day(formula.date) : formula[kind] ?? null
        }
        case "rollup": {
            const rollup = asObject(value)
            const kind = asText(rollup.type)
            if (kind === "array") return asList(rollup.array).map(readProperty)
            return kind === "date" ? day(rollup.date) : rollup[kind] ?? null
        }
        case "unique_id": {
            const id = asObject(value)
            return typeof id.number === "number" ? (id.prefix ? `${asText(id.prefix)}-${id.number}` : id.number) : null
        }
        case "verification": return asText(asObject(value).state) || null
        default: return null
    }
}

/** A page as later steps read it. */
export function readPage(raw: unknown) {
    const page = asObject(raw)
    const properties = Object.entries(asObject(page.properties))
    const title = properties.find(([, property]) => asObject(property).type === "title")
    return {
        id: asText(page.id),
        url: asText(page.url),
        title: title ? plainText(asObject(title[1]).title) : "",
        // fromEntries makes an own field even of a name like "__proto__".
        properties: Object.fromEntries(properties.map(([name, property]) => [name, readProperty(property)])),
        createdTime: asText(page.created_time),
        lastEditedTime: asText(page.last_edited_time),
        inTrash: page.in_trash === true,
    }
}

/** A search result: a page, or a database (Notion calls what holds its items a data source). */
export function readFound(raw: unknown) {
    const found = asObject(raw)
    const database = found.object === "data_source"
    const page = readPage(found)
    return {
        id: page.id,
        type: database ? "database" as const : "page" as const,
        title: database ? plainText(found.title) : page.title,
        url: page.url,
        createdTime: page.createdTime,
        lastEditedTime: page.lastEditedTime,
        ...(database ? { databaseId: asText(asObject(found.parent).database_id) } : {}),
    }
}
