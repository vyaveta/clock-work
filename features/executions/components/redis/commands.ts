import { clip } from "@/features/chat/failure"
import type { RedisReply, RedisServerError } from "@/features/databases/server/redis"
import type { WorkflowContext } from "@/features/executions/types"
import { WHOLE_VARIABLE } from "../for-each/config"
import { toText } from "../if-else/evaluate"
import { render, resolveTemplate } from "../modify/apply"
import {
    DEFAULT_MAX, MAX_FIELD_NAME, MAX_HASH_FIELDS, MAX_ITEMS, MAX_KEY_LENGTH, MAX_VALUE_BYTES, actionInfo, expirySeconds, wholeNumber,
    type RedisAction, type RedisData,
} from "./config"

/**
 * What the Redis step does, in two parts: the planner (planRedis) turns the settings and the run's data into one
 * command, and `execute` carries the command out through whatever sends text to Redis. Neither knows about the
 * network, so the rules can be checked on their own. Written up in documentation/SUPABASE_AND_REDIS_NODES.md.
 *
 * Everything is text to Redis. A value that is only one variable is saved as that variable's text: numbers as
 * digits, lists and objects as JSON. A variable with no value stops the step instead of saving an empty string.
 */

/** A setting that can't be turned into a command. The message says which, in words for the person who built the workflow. */
export class RedisPlanError extends Error {
    constructor(message: string) {
        super(message)
        this.name = "RedisPlanError"
    }
}

export type Side = "start" | "end"

export type RedisCommand =
    | { action: "get"; key: string }
    | { action: "set"; key: string; value: string; seconds: number | null; onlyIfMissing: boolean }
    | { action: "delete"; keys: string[] }
    | { action: "increment"; key: string; by: number; seconds: number | null }
    | { action: "expire"; key: string; seconds: number | null }
    | { action: "list_push"; key: string; items: string[]; side: Side }
    | { action: "list_pop"; key: string; side: Side }
    | { action: "list_read"; key: string; start: number; stop: number; max: number }
    | { action: "hash_set"; key: string; fields: [name: string, value: string][] }
    | { action: "hash_get"; key: string; names: string[] }
    | { action: "keys"; pattern: string; max: number }
    | { action: "publish"; channel: string; message: string }

export type RedisPlan = {
    /** What the history records for the step. Never holds the connection URL. */
    summary: Record<string, unknown>
    /** What to send; null when there is nothing to do (an empty list of keys to delete). */
    command: RedisCommand | null
}

const SECRET_NAME = /pass(?:word|wd)?|secret|token|api[_-]?key|authorization|credential|private|session/i
const MAX_TOTAL_BYTES = 2_000_000
const bytesOf = (value: string) => new TextEncoder().encode(value).length

const fail = (message: string): never => {
    throw new RedisPlanError(message)
}

const nameOf = (template: string) => template.trim().replace(/^\{\{\s*|\s*\}\}$/g, "")

/** Filled-in text, for a setting with {{variables}} in it. */
function fill(template: string, context: WorkflowContext, what: string): string {
    try {
        return render(template, context)
    } catch (error) {
        const reason = error instanceof Error ? error.message.split("\n")[0] : ""
        return fail(`A {{variable}} in ${what} could not be read. ${reason}`.trim())
    }
}

/** A value as text. A lone variable with nothing in it stops the step: saving "" for a missing value would hide the mistake. */
function valueText(template: string, context: WorkflowContext, what: string): string {
    if (!WHOLE_VARIABLE.test(template)) return fill(template, context, what)
    const raw = resolveTemplate(template, context, fail)
    if (raw === undefined || raw === null) return fail(`${what} has no value: ${nameOf(template)} is empty.`)
    return toText(raw)
}

/** A key, channel or pattern: filled in and checked. */
function nameText(template: string, context: WorkflowContext, what: string): string {
    const text = fill(template, context, what).trim()
    if (!text) return fail(`The ${what} is empty: a variable in it had no value.`)
    if (text.length > MAX_KEY_LENGTH) return fail(`The ${what} is ${text.length.toLocaleString()} characters; up to ${MAX_KEY_LENGTH} are allowed.`)
    if (/[\u0000-\u001f\u007f]/.test(text)) return fail(`The ${what} has a character that can't be in a name.`)
    return text
}

/** A whole number from a setting that may hold a variable. */
function numberOf(template: string, what: string, context: WorkflowContext, range?: [min: number, max: number], fallback?: number): number {
    const raw = template.trim()
    if (!raw && fallback !== undefined) return fallback
    const text = fill(raw, context, what).trim()
    const number = wholeNumber(text)
    if (number === null) return fail(`${what} must be a whole number, and it is ${text ? `"${clip(text, 30)}"` : "empty"}.`)
    if (range && (number < range[0] || number > range[1])) return fail(`${what} must be from ${range[0].toLocaleString()} to ${range[1].toLocaleString()}, and it is ${number.toLocaleString()}.`)
    return number
}

/** How long a key lasts, from the amount (which may be a variable) and the unit. */
function secondsOf(data: RedisData, context: WorkflowContext): number | null {
    const amount = data.expireAmount.trim()
    if (!amount) return null
    const filled = fill(amount, context, "the expiry").trim()
    const result = expirySeconds(filled, data.expireUnit)
    if ("error" in result) return fail(`${filled ? `The expiry "${clip(filled, 30)}"` : "The expiry"} can't be used. ${result.error}`)
    return result.seconds
}

/** A list from a lone variable that holds one: each item as text. Otherwise null. */
function listOf(template: string, context: WorkflowContext): string[] | null {
    if (!WHOLE_VARIABLE.test(template)) return null
    const raw = resolveTemplate(template, context, fail)
    if (!Array.isArray(raw)) return null
    if (raw.length > MAX_ITEMS) return fail(`${nameOf(template)} has ${raw.length.toLocaleString()} items; up to ${MAX_ITEMS.toLocaleString()} are used in one step.`)
    return raw.filter((item) => item !== undefined && item !== null).map((item) => toText(item))
}

const hide = (key: string, value: string) => (SECRET_NAME.test(key) ? "•••" : clip(value.replace(/\s+/g, " "), 80))

function checkSize(values: string[], what: string) {
    let total = 0
    for (const value of values) {
        const size = bytesOf(value)
        if (size > MAX_VALUE_BYTES) fail(`A value of ${what} is ${Math.round(size / 1024).toLocaleString()} KB; up to ${Math.round(MAX_VALUE_BYTES / 1000)} KB are saved in one value.`)
        total += size
    }
    if (total > MAX_TOTAL_BYTES) fail(`${what} adds up to ${Math.round(total / 1024).toLocaleString()} KB; up to ${Math.round(MAX_TOTAL_BYTES / 1000)} KB are sent in one step.`)
}

/** Builds the command for a step. Throws RedisPlanError when a setting or a value can't be used. */
export function planRedis(data: RedisData, context: WorkflowContext): RedisPlan {
    const action: RedisAction = data.action
    const info = actionInfo(action)
    const summary: Record<string, unknown> = { action: info.label }

    if (action === "delete") {
        const keys: string[] = []
        for (const line of data.key.split(/\r?\n/).map((entry) => entry.trim()).filter(Boolean)) {
            // A line that is one list variable stands for every key in the list, like the keys "Find keys" found.
            const list = listOf(line, context)
            if (list) keys.push(...list.map((key) => key.trim()).filter(Boolean))
            else keys.push(nameText(line, context, "key"))
        }
        const unique = [...new Set(keys)]
        if (unique.length > MAX_ITEMS) fail(`${unique.length.toLocaleString()} keys were given; up to ${MAX_ITEMS.toLocaleString()} are deleted in one step.`)
        for (const key of unique) {
            if (key.length > MAX_KEY_LENGTH) fail(`The key "${clip(key, 40)}" is longer than ${MAX_KEY_LENGTH} characters.`)
        }
        summary.keys = unique.length > 5 ? [...unique.slice(0, 5), `…and ${unique.length - 5} more`] : unique
        return { summary, command: unique.length ? { action, keys: unique } : null }
    }

    if (action === "keys") {
        const pattern = nameText(data.key, context, "pattern")
        const max = numberOf(data.max, "The most to bring back", context, [1, MAX_ITEMS], DEFAULT_MAX)
        Object.assign(summary, { pattern, max })
        return { summary, command: { action, pattern, max } }
    }

    if (action === "publish") {
        const channel = nameText(data.key, context, "channel")
        const message = valueText(data.value, context, "The message")
        checkSize([message], "the message")
        Object.assign(summary, { channel, message: hide(channel, message) })
        return { summary, command: { action, channel, message } }
    }

    const key = nameText(data.key, context, "key")
    summary.key = key

    switch (action) {
        case "get":
            return { summary, command: { action, key } }
        case "set": {
            const value = valueText(data.value, context, "The value")
            checkSize([value], "the value")
            const seconds = secondsOf(data, context)
            Object.assign(summary, { value: hide(key, value), ...(seconds ? { expiresInSeconds: seconds } : {}), ...(data.onlyIfMissing ? { onlyIfMissing: true } : {}) })
            return { summary, command: { action, key, value, seconds, onlyIfMissing: data.onlyIfMissing } }
        }
        case "increment": {
            const by = numberOf(data.by, "The amount to add", context)
            const seconds = secondsOf(data, context)
            Object.assign(summary, { by, ...(seconds ? { expiresInSecondsWhenCreated: seconds } : {}) })
            return { summary, command: { action, key, by, seconds } }
        }
        case "expire": {
            const seconds = secondsOf(data, context)
            summary.expiresInSeconds = seconds ?? "never (expiry removed)"
            return { summary, command: { action, key, seconds } }
        }
        case "list_push": {
            const many = listOf(data.value, context)
            const items = many ?? [valueText(data.value, context, "The item")]
            checkSize(items, "the items")
            Object.assign(summary, { side: data.side, items: items.length, ...(items.length === 1 ? { value: hide(key, items[0]) } : {}) })
            return { summary, command: items.length ? { action, key, items, side: data.side } : null }
        }
        case "list_pop":
            summary.side = data.side
            return { summary, command: { action, key, side: data.side } }
        case "list_read": {
            const start = numberOf(data.start, "The first position", context)
            const stop = numberOf(data.stop, "The last position", context)
            const max = numberOf(data.max, "The most to bring back", context, [1, MAX_ITEMS], DEFAULT_MAX)
            Object.assign(summary, { from: start, to: stop, max })
            return { summary, command: { action, key, start, stop, max } }
        }
        case "hash_set": {
            const fields: [string, string][] = []
            if (data.fieldsFrom === "variable") {
                const raw = resolveTemplate(data.fieldsVariable, context, fail)
                const name = nameOf(data.fieldsVariable)
                if (raw === undefined || raw === null) return fail(`${name} has no value. It has to hold the fields as an object.`)
                if (typeof raw !== "object" || Array.isArray(raw)) return fail(`${name} is not an object. It has to hold the fields, like {"name": "Ada"}.`)
                for (const [field, value] of Object.entries(raw as Record<string, unknown>)) {
                    if (field.length > MAX_FIELD_NAME) fail(`The field name "${clip(field, 40)}" is longer than ${MAX_FIELD_NAME} characters.`)
                    // A field with no value (null) is left out: saving the word "null" would not mean "empty".
                    if (value !== undefined && value !== null) fields.push([field, toText(value)])
                }
            } else {
                for (const field of data.fields) {
                    const name = fill(field.name, context, "a field's name").trim()
                    if (!name) fail("A field's name is empty: a variable in it had no value.")
                    if (name.length > MAX_FIELD_NAME) fail(`The field name "${clip(name, 40)}" is longer than ${MAX_FIELD_NAME} characters.`)
                    fields.push([name, valueText(field.value, context, `The value of ${name}`)])
                }
            }
            if (fields.length > MAX_HASH_FIELDS) fail(`${fields.length.toLocaleString()} fields were given; up to ${MAX_HASH_FIELDS} are saved in one step.`)
            // The same name twice saves the last value: say so in the history, not silently.
            const unique = new Map(fields)
            checkSize([...unique.values()], "the fields")
            summary.fields = Object.fromEntries([...unique].slice(0, 20).map(([name, value]) => [name, hide(name, value)]))
            return { summary, command: unique.size ? { action, key, fields: [...unique] } : null }
        }
        case "hash_get": {
            const names = data.fieldNames.split(/\r?\n|,/).map((entry) => entry.trim()).filter(Boolean).map((entry) => fill(entry, context, "a field's name").trim()).filter(Boolean)
            if (names.length > MAX_HASH_FIELDS) fail(`${names.length.toLocaleString()} fields were named; up to ${MAX_HASH_FIELDS} are read in one step.`)
            summary.fields = names.length ? names : "all"
            return { summary, command: { action, key, names: [...new Set(names)] } }
        }
    }
}

/* Carrying a command out. */

/** Sends one command and gives its answer; an error answer throws (features/databases/server/redis.ts). */
export type Send = (args: (string | number)[]) => Promise<Exclude<RedisReply, RedisServerError>>

const asNumber = (reply: unknown) => (typeof reply === "number" ? reply : typeof reply === "string" && /^-?\d+$/.test(reply) ? Number(reply) : 0)
const asText = (reply: unknown) => (typeof reply === "string" ? reply : null)
const asList = (reply: unknown): unknown[] => (Array.isArray(reply) ? reply : [])

/** A value as JSON, when it is JSON: a number, a list, an object, true or false. Otherwise nothing. */
export function parseJson(value: string | null): unknown {
    if (value === null) return null
    try {
        const parsed: unknown = JSON.parse(value)
        return parsed
    } catch {
        return null
    }
}

/** A list or hash with more than this is not read whole. */
const MAX_HASH_READ = 2000
const SCAN_BATCH = 500
const SCAN_ROUNDS = 400
const SCAN_WITHIN_MS = 20_000
const DELETE_AT_ONCE = 200

/** What a step that had nothing to do gives back. */
export function emptyResult(action: RedisAction): Record<string, unknown> {
    switch (action) {
        case "delete": return { deleted: 0 }
        case "list_push": return { length: null }
        case "hash_set": return { added: 0 }
        default: return {}
    }
}

/** Carries out a command and gives what later steps can read from it (redisFields in config.ts). */
export async function execute(command: RedisCommand, send: Send, now: () => number = Date.now): Promise<Record<string, unknown>> {
    switch (command.action) {
        case "get": {
            const value = asText(await send(["GET", command.key]))
            const ttl = value === null ? null : asNumber(await send(["TTL", command.key]))
            return { value, json: parseJson(value), exists: value !== null, ttl: ttl !== null && ttl >= 0 ? ttl : null }
        }
        case "set": {
            const args: (string | number)[] = ["SET", command.key, command.value]
            if (command.seconds) args.push("EX", command.seconds)
            if (command.onlyIfMissing) args.push("NX")
            const reply = await send(args)
            return { saved: reply === "OK", key: command.key }
        }
        case "delete": {
            let deleted = 0
            for (let at = 0; at < command.keys.length; at += DELETE_AT_ONCE) {
                deleted += asNumber(await send(["DEL", ...command.keys.slice(at, at + DELETE_AT_ONCE)]))
            }
            return { deleted }
        }
        case "increment": {
            // The key is made first, so it is known whether this call made it (and a new counter gets its expiry once, not on every call).
            const made = await send(["SET", command.key, "0", "NX", ...(command.seconds ? ["EX", command.seconds] : [])])
            const value = asNumber(await send(["INCRBY", command.key, command.by]))
            return { value, created: made === "OK" }
        }
        case "expire": {
            const reply = command.seconds ? await send(["EXPIRE", command.key, command.seconds]) : await send(["PERSIST", command.key])
            return { applied: asNumber(reply) === 1 }
        }
        case "list_push": {
            // Pushing at the start puts each item in front of the last, so they are given in reverse to end up in the order they were written.
            const items = command.side === "start" ? [...command.items].reverse() : command.items
            return { length: asNumber(await send([command.side === "start" ? "LPUSH" : "RPUSH", command.key, ...items])) }
        }
        case "list_pop": {
            const value = asText(await send([command.side === "start" ? "LPOP" : "RPOP", command.key]))
            return { value, json: parseJson(value), empty: value === null }
        }
        case "list_read": {
            const length = asNumber(await send(["LLEN", command.key]))
            // The positions the way Redis reads them: a negative one counts from the end.
            const first = command.start < 0 ? Math.max(length + command.start, 0) : command.start
            let last = Math.min(command.stop < 0 ? length + command.stop : command.stop, length - 1)
            if (!length || first > last) return { items: [], length, count: 0, truncated: false }
            const truncated = last - first + 1 > command.max
            if (truncated) last = first + command.max - 1
            const items = asList(await send(["LRANGE", command.key, first, last])).map((item) => asText(item) ?? "")
            return { items, length, count: items.length, truncated }
        }
        case "hash_set": {
            const flat = command.fields.flatMap(([name, value]) => [name, value])
            return { added: asNumber(await send(["HSET", command.key, ...flat])) }
        }
        case "hash_get": {
            if (command.names.length) {
                const values = asList(await send(["HMGET", command.key, ...command.names]))
                const fields = Object.fromEntries(command.names.map((name, index) => [name, asText(values[index])]))
                const found = values.filter((value) => value !== null).length
                return { fields, count: found, exists: found > 0 }
            }
            const size = asNumber(await send(["HLEN", command.key]))
            if (!size) return { fields: {}, count: 0, exists: false }
            if (size > MAX_HASH_READ) throw new RedisPlanError(`The key has ${size.toLocaleString()} fields, too many to read at once. Name the fields you need.`)
            const flat = asList(await send(["HGETALL", command.key]))
            const entries: [string, string][] = []
            for (let at = 0; at + 1 < flat.length; at += 2) entries.push([asText(flat[at]) ?? "", asText(flat[at + 1]) ?? ""])
            return { fields: Object.fromEntries(entries), count: entries.length, exists: entries.length > 0 }
        }
        case "keys": {
            const found = new Set<string>()
            let cursor = "0"
            let more = false
            const deadline = now() + SCAN_WITHIN_MS
            for (let round = 0; round < SCAN_ROUNDS; round++) {
                const reply = asList(await send(["SCAN", cursor, "MATCH", command.pattern, "COUNT", SCAN_BATCH]))
                cursor = asText(reply[0]) ?? "0"
                for (const key of asList(reply[1])) {
                    const name = asText(key)
                    if (name !== null) found.add(name)
                }
                more = cursor !== "0"
                if (!more || found.size >= command.max) break
                if (now() > deadline) break
            }
            const all = [...found]
            return { keys: all.slice(0, command.max), count: Math.min(all.length, command.max), truncated: more || all.length > command.max }
        }
        case "publish":
            return { receivers: asNumber(await send(["PUBLISH", command.channel, command.message])) }
    }
}
