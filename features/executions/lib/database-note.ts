/**
 * The line under a Supabase or a Redis step in the run history: what it did, from what the step recorded before it
 * ran (its `input`) and what it made (its `output`, the variables it added). Kept apart from the timeline so it can be
 * checked on its own.
 */

const record = (value: unknown): Record<string, unknown> | undefined =>
    value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined

/** The result a database step added: the one variable in its output. */
const resultOf = (output: unknown) => {
    const added = record(output)
    return added ? Object.values(added).map(record).find(Boolean) : undefined
}

const count = (amount: number, word: string) => `${amount.toLocaleString()} ${word}${amount === 1 ? "" : "s"}`

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max)}…` : text)

const text = (value: unknown) => (typeof value === "string" && value ? value : undefined)

function supabaseNote(input: Record<string, unknown>, result: Record<string, unknown> | undefined) {
    const table = text(input.table)
    const rows = typeof result?.count === "number" ? result.count : undefined
    const saved = typeof input.rows === "number" ? input.rows : undefined
    const of = (preposition: string) => (table ? ` ${preposition} ${table}` : "")
    switch (input.action) {
        case "select": return rows === undefined ? undefined : `Got ${count(rows, "row")}${of("from")}`
        case "insert": return saved === 0 ? "No rows to add, so nothing was sent" : saved === undefined ? undefined : `Added ${count(saved, "row")}${of("to")}`
        case "upsert": return saved === 0 ? "No rows to save, so nothing was sent" : saved === undefined ? undefined : `Added or updated ${count(saved, "row")}${of("in")}`
        case "update": return rows === undefined ? `Updated rows${of("in")}` : `Updated ${count(rows, "row")}${of("in")}`
        case "delete": return rows === undefined ? `Deleted rows${of("from")}` : `Deleted ${count(rows, "row")}${of("from")}`
        case "rpc": return text(input.function) ? `Ran ${text(input.function)}` : "Ran a function"
        default: return undefined
    }
}

function redisNote(input: Record<string, unknown>, result: Record<string, unknown> | undefined) {
    const action = text(input.action)
    if (!action) return undefined
    const keys = Array.isArray(input.keys) ? input.keys : undefined
    const target = text(input.key) ?? text(input.pattern) ?? text(input.channel) ?? (keys && typeof keys[0] === "string" ? keys[0] : undefined)
    const line = target ? `${action}: ${clip(target, 40)}` : action
    if (!result) return line
    const number = (name: string) => (typeof result[name] === "number" ? result[name] as number : undefined)
    switch (action) {
        case "Get a value": return result.exists === false ? `${line} (not found)` : line
        case "Save a value": return result.saved === false ? `${line} (not saved: it was already there)` : line
        case "Add to a counter": return number("value") === undefined ? line : `${line} (now ${number("value")?.toLocaleString()})`
        case "Take from a list": return result.empty === true ? `${line} (the list was empty)` : line
        case "Find keys": return number("count") === undefined ? line : `${line} (${count(number("count") ?? 0, "key")} found)`
        case "Delete keys": return number("deleted") === undefined ? line : `${line} (${number("deleted")?.toLocaleString()} deleted)`
        case "Publish a message": return number("receivers") === undefined ? line : `${line} (${count(number("receivers") ?? 0, "listener")})`
        default: return line
    }
}

/** What a successful Supabase or Redis step did, in a short line. Undefined for other steps and for what wasn't recorded. */
export function databaseNote(nodeType: string, input: unknown, output: unknown): string | undefined {
    const recorded = record(input)
    if (!recorded) return undefined
    if (nodeType === "SUPABASE") return supabaseNote(recorded, resultOf(output))
    if (nodeType === "REDIS") return redisNote(recorded, resultOf(output))
    return undefined
}
