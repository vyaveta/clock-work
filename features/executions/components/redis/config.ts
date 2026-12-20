import { preview } from "@/features/chat/failure"
import { resultNameProblem, textOf } from "@/features/chat/rules"
import { HAS_VARIABLE, WHOLE_VARIABLE } from "../for-each/config"

/**
 * Redis settings, shared by the dialog, the canvas card, the planner and the run.
 * Written up in documentation/SUPABASE_AND_REDIS_NODES.md; keep the two in step.
 */

export type RedisAction =
    | "get" | "set" | "delete"
    | "increment" | "expire"
    | "list_push" | "list_pop" | "list_read"
    | "hash_set" | "hash_get"
    | "keys" | "publish"

export type ActionGroup = "Values" | "Counters" | "Expiry" | "Lists" | "Hashes" | "Find" | "Messages"

export type ActionInfo = {
    value: RedisAction
    label: string
    group: ActionGroup
    description: string
    /** What the first box is called, and what goes in it. */
    keyLabel: string
    keyPlaceholder: string
    keyHelp: string
}

export const REDIS_ACTIONS: ActionInfo[] = [
    { value: "get", label: "Get a value", group: "Values", description: "Reads the text saved under a key.", keyLabel: "Key", keyPlaceholder: "user:{{item.id}}", keyHelp: "The name the value is saved under." },
    { value: "set", label: "Save a value", group: "Values", description: "Saves text under a key, replacing what was there. It can expire on its own.", keyLabel: "Key", keyPlaceholder: "user:{{item.id}}", keyHelp: "The name to save it under." },
    { value: "delete", label: "Delete keys", group: "Values", description: "Removes keys, whatever they hold.", keyLabel: "Keys to delete", keyPlaceholder: "session:{{item.id}}", keyHelp: "One key per line. Exact names only: a * is not a pattern here." },
    { value: "increment", label: "Add to a counter", group: "Counters", description: "Adds to a whole number. A key that isn't there yet starts at 0.", keyLabel: "Counter key", keyPlaceholder: "hits:{{item.id}}", keyHelp: "The key that holds the number." },
    { value: "expire", label: "Set or remove expiry", group: "Expiry", description: "Makes a key disappear after a while, or makes it stay for good.", keyLabel: "Key", keyPlaceholder: "session:{{item.id}}", keyHelp: "The key to change." },
    { value: "list_push", label: "Add to a list", group: "Lists", description: "Puts an item at the start or the end of a list. A list that isn't there yet is made.", keyLabel: "List key", keyPlaceholder: "queue:emails", keyHelp: "The key that holds the list." },
    { value: "list_pop", label: "Take from a list", group: "Lists", description: "Removes the first or the last item of a list and gives it to the next steps.", keyLabel: "List key", keyPlaceholder: "queue:emails", keyHelp: "The key that holds the list." },
    { value: "list_read", label: "Read a list", group: "Lists", description: "Reads items of a list without removing them.", keyLabel: "List key", keyPlaceholder: "queue:emails", keyHelp: "The key that holds the list." },
    { value: "hash_set", label: "Save fields", group: "Hashes", description: "Saves several named fields under one key, like a small record.", keyLabel: "Key", keyPlaceholder: "profile:{{item.id}}", keyHelp: "The key that holds the fields." },
    { value: "hash_get", label: "Read fields", group: "Hashes", description: "Reads the fields saved under a key, all or just the ones you name.", keyLabel: "Key", keyPlaceholder: "profile:{{item.id}}", keyHelp: "The key that holds the fields." },
    { value: "keys", label: "Find keys", group: "Find", description: "Lists the keys whose name matches a pattern.", keyLabel: "Pattern", keyPlaceholder: "session:*", keyHelp: "* stands for anything, ? for one character, [ab] for a or b." },
    { value: "publish", label: "Publish a message", group: "Messages", description: "Sends a message to everyone listening on a channel. It is not saved.", keyLabel: "Channel", keyPlaceholder: "orders", keyHelp: "The channel's name." },
]

export const ACTION_GROUPS: ActionGroup[] = ["Values", "Counters", "Expiry", "Lists", "Hashes", "Find", "Messages"]

export const actionInfo = (action: RedisAction) => REDIS_ACTIONS.find((item) => item.value === action) ?? REDIS_ACTIONS[0]

export type ExpiryUnit = "seconds" | "minutes" | "hours" | "days"
export const EXPIRY_UNITS: { value: ExpiryUnit; label: string; seconds: number }[] = [
    { value: "seconds", label: "seconds", seconds: 1 },
    { value: "minutes", label: "minutes", seconds: 60 },
    { value: "hours", label: "hours", seconds: 3600 },
    { value: "days", label: "days", seconds: 86_400 },
]

/** One field of a hash: a name and its value. Both can hold {{variables}}. */
export type HashField = { id: string; name: string; value: string }

export type RedisData = {
    variableName: string
    /** The saved Redis connection (a credential). */
    credentialId: string
    action: RedisAction
    /** The key, or for some actions the keys (one per line), the pattern or the channel. Can hold {{variables}}. */
    key: string
    /** What to save, add or publish. */
    value: string
    /** Save a value, add to a counter, set expiry: after how long the key goes. Empty for never (for "set expiry": remove it). */
    expireAmount: string
    expireUnit: ExpiryUnit
    /** Save a value: leave the key alone when it already exists. */
    onlyIfMissing: boolean
    /** Add to a counter: how much. */
    by: string
    /** Lists: which end. */
    side: "start" | "end"
    /** Read a list: which items. 0 is the first, -1 the last. */
    start: string
    stop: string
    /** Read a list and find keys: the most to bring back. */
    max: string
    fieldsFrom: "fields" | "variable"
    fields: HashField[]
    fieldsVariable: string
    /** Read fields: the ones to read, one per line. Empty for all. */
    fieldNames: string
}

export const DEFAULT_REDIS: RedisData = {
    variableName: "redis",
    credentialId: "",
    action: "get",
    key: "",
    value: "",
    expireAmount: "",
    expireUnit: "minutes",
    onlyIfMissing: false,
    by: "1",
    side: "end",
    start: "0",
    stop: "-1",
    max: "100",
    fieldsFrom: "fields",
    fields: [],
    fieldsVariable: "",
    fieldNames: "",
}

/* Limits. A value is text, and what one step sends or reads is kept in the run, which can only hold so much. */

export const MAX_KEY_LENGTH = 512
export const MAX_VALUE_BYTES = 1_000_000
export const MAX_ITEMS = 1000
export const MAX_HASH_FIELDS = 100
export const MAX_DELETE_KEYS = 100
export const MAX_FIELD_NAME = 256
export const DEFAULT_MAX = 100
/** Ten years: Redis accepts more, but a key that outlives the project is no longer "expiring". */
export const MAX_EXPIRY_SECONDS = 315_360_000

const text = (value: unknown) => (typeof value === "string" ? value : "")
const asText = (value: unknown, fallback: string) => (typeof value === "number" ? String(value) : typeof value === "string" ? value.trim() : fallback)

/** A step's saved settings, with anything missing or of the wrong kind replaced by the default. */
export function toRedisData(raw: unknown): RedisData {
    const data = raw && typeof raw === "object" ? raw as Record<string, unknown> : {}
    const ids = new Set<string>()
    const fields = (Array.isArray(data.fields) ? data.fields : []).slice(0, MAX_HASH_FIELDS).map((entry, index): HashField => {
        const item = (entry && typeof entry === "object" ? entry : {}) as Record<string, unknown>
        // Ids only key the rows in the dialog; a missing or repeated one gets a stable stand-in.
        let id = text(item.id) || `field-${index}`
        if (ids.has(id)) id = `${id}-${index}`
        ids.add(id)
        return { id, name: text(item.name).trim(), value: text(item.value) }
    })
    return {
        variableName: textOf(data.variableName, DEFAULT_REDIS.variableName),
        credentialId: textOf(data.credentialId),
        action: REDIS_ACTIONS.find((item) => item.value === data.action)?.value ?? DEFAULT_REDIS.action,
        key: text(data.key).trim(),
        value: text(data.value),
        expireAmount: asText(data.expireAmount, ""),
        expireUnit: EXPIRY_UNITS.find((unit) => unit.value === data.expireUnit)?.value ?? DEFAULT_REDIS.expireUnit,
        onlyIfMissing: data.onlyIfMissing === true,
        by: "by" in data ? asText(data.by, "") : DEFAULT_REDIS.by,
        side: data.side === "start" ? "start" : "end",
        start: "start" in data ? asText(data.start, "") : DEFAULT_REDIS.start,
        stop: "stop" in data ? asText(data.stop, "") : DEFAULT_REDIS.stop,
        max: "max" in data ? asText(data.max, "") : DEFAULT_REDIS.max,
        fieldsFrom: data.fieldsFrom === "variable" ? "variable" : "fields",
        fields,
        fieldsVariable: text(data.fieldsVariable).trim(),
        fieldNames: text(data.fieldNames),
    }
}

export const blankHashField = (id: string): HashField => ({ id, name: "", value: "" })
export const hashField = (id: string, part: "name" | "value") => `field:${id}:${part}`

/** Which of the optional boxes an action shows. The dialog and the checks ask the same questions. */
export const usesValue = (action: RedisAction) => action === "set" || action === "list_push" || action === "publish"
export const usesExpiry = (action: RedisAction) => action === "set" || action === "increment" || action === "expire"
export const usesSide = (action: RedisAction) => action === "list_push" || action === "list_pop"
/** What a repeat would do again: add twice, take two items, send two messages. Such a step is not tried again when it may have gone through. */
export const isRepeatUnsafe = (data: Pick<RedisData, "action" | "onlyIfMissing">) =>
    data.action === "increment" || data.action === "list_push" || data.action === "list_pop" || data.action === "publish" || (data.action === "set" && data.onlyIfMissing)

/** The integer in a box, or null when it isn't one. Variables are skipped by the callers. */
export const wholeNumber = (raw: string): number | null => (/^[+-]?\d{1,15}$/.test(raw.trim()) ? Number(raw.trim()) : null)

/** The seconds in an expiry: null when there is none (empty, or 0), or an error to show. */
export function expirySeconds(amount: string, unit: ExpiryUnit): { seconds: number | null } | { error: string } {
    const raw = amount.trim()
    if (!raw) return { seconds: null }
    if (!/^\d{1,9}(\.\d{1,3})?$/.test(raw)) return { error: "Enter how long as a number, like 30 or 1.5." }
    const seconds = Math.round(Number(raw) * (EXPIRY_UNITS.find((entry) => entry.value === unit)?.seconds ?? 1))
    if (Number(raw) === 0) return { seconds: null }
    if (seconds < 1) return { error: "That is less than a second. Enter a longer time." }
    if (seconds > MAX_EXPIRY_SECONDS) return { error: "That is more than ten years. Leave it empty to keep the key for good." }
    return { seconds }
}

export type RedisProblem = { field: string; message: string }

/** The problem with a key that is typed in (no variable in it). */
function literalKeyProblem(key: string, what: string): string | undefined {
    if (key.length > MAX_KEY_LENGTH) return `A ${what} holds up to ${MAX_KEY_LENGTH} characters.`
    // Line breaks and other control characters are never part of a name someone meant.
    if (/[\u0000-\u001f\u007f]/.test(key)) return `That ${what} has a character that can't be typed in a name.`
    return undefined
}

/** The first thing wrong with a step's settings, or null. Used by the dialog and by the run. */
export function redisProblem(data: RedisData): RedisProblem | null {
    const problem = (field: string, message: string) => ({ field, message })
    const name = resultNameProblem(data.variableName)
    if (name) return problem("variableName", name)
    if (!data.credentialId) return problem("credentialId", "Choose the Redis connection to use.")

    const info = actionInfo(data.action)
    if (!data.key.trim()) return problem("key", data.action === "delete" ? "Enter the key to delete, one per line." : data.action === "keys" ? "Enter the pattern to search for, like session:*" : data.action === "publish" ? "Enter the channel to publish on." : "Enter the key.")
    if (!HAS_VARIABLE.test(data.key)) {
        const lines = data.action === "delete" ? data.key.split(/\r?\n/).map((line) => line.trim()).filter(Boolean) : [data.key.trim()]
        if (data.action === "delete" && lines.length > MAX_DELETE_KEYS) return problem("key", `Up to ${MAX_DELETE_KEYS} keys can be deleted in one step.`)
        for (const line of lines) {
            const invalid = literalKeyProblem(line, info.keyLabel.toLowerCase())
            if (invalid) return problem("key", invalid)
        }
    }

    if (usesValue(data.action) && !data.value.trim() && !(data.action === "set" && data.value.length > 0)) {
        return problem("value", data.action === "publish" ? "Write the message to publish, or insert a variable that holds it." : data.action === "list_push" ? "Enter the item to add, or a variable that holds it (a list adds every item)." : "Enter the value to save, or insert a variable that holds it.")
    }
    if (usesValue(data.action) && !HAS_VARIABLE.test(data.value) && new TextEncoder().encode(data.value).length > MAX_VALUE_BYTES) {
        return problem("value", `That is too long. A value holds up to ${(MAX_VALUE_BYTES / 1_000_000).toLocaleString()} MB.`)
    }

    if (usesExpiry(data.action) && !HAS_VARIABLE.test(data.expireAmount)) {
        const expiry = expirySeconds(data.expireAmount, data.expireUnit)
        if ("error" in expiry) return problem("expireAmount", expiry.error)
    }
    if (usesExpiry(data.action) && HAS_VARIABLE.test(data.expireAmount) && !WHOLE_VARIABLE.test(data.expireAmount)) {
        return problem("expireAmount", "Use just one variable here, like {{item.minutes}}, or type a number.")
    }

    if (data.action === "increment") {
        if (!data.by.trim()) return problem("by", "Enter how much to add. Use a negative number, like -1, to count down.")
        if (!HAS_VARIABLE.test(data.by) && wholeNumber(data.by) === null) return problem("by", "Enter a whole number, like 1 or -5.")
    }

    if (data.action === "list_read") {
        for (const field of ["start", "stop"] as const) {
            if (!data[field].trim()) return problem(field, "Enter a position: 0 is the first item, -1 the last.")
            if (!HAS_VARIABLE.test(data[field]) && wholeNumber(data[field]) === null) return problem(field, "Enter a whole number: 0 is the first item, -1 the last.")
        }
    }
    if (data.action === "list_read" || data.action === "keys") {
        if (data.max.trim() && !HAS_VARIABLE.test(data.max)) {
            const max = /^\d{1,5}$/.test(data.max.trim()) ? Number(data.max.trim()) : 0
            if (max < 1 || max > MAX_ITEMS) return problem("max", `Enter a number from 1 to ${MAX_ITEMS.toLocaleString()}, or leave it empty for ${DEFAULT_MAX}.`)
        }
    }

    if (data.action === "hash_set") {
        if (data.fieldsFrom === "variable") {
            if (!WHOLE_VARIABLE.test(data.fieldsVariable)) return problem("fieldsVariable", "Insert one variable that holds the fields as an object, like {{item}}.")
        } else {
            if (!data.fields.length) return problem("fields", "Add at least one field to save.")
            const seen = new Set<string>()
            for (const field of data.fields) {
                const key = field.name.trim()
                if (!key) return problem(hashField(field.id, "name"), "Name the field.")
                if (key.length > MAX_FIELD_NAME) return problem(hashField(field.id, "name"), `A field's name holds up to ${MAX_FIELD_NAME} characters.`)
                if (!HAS_VARIABLE.test(key)) {
                    if (seen.has(key)) return problem(hashField(field.id, "name"), `${key} is listed twice.`)
                    seen.add(key)
                }
                if (new TextEncoder().encode(field.value).length > MAX_VALUE_BYTES) return problem(hashField(field.id, "value"), "That is too long. A value holds up to 1 MB.")
            }
        }
    }

    if (data.action === "hash_get" && data.fieldNames.split(/\r?\n|,/).filter((line) => line.trim()).length > MAX_HASH_FIELDS) {
        return problem("fieldNames", `Name up to ${MAX_HASH_FIELDS} fields, or leave it empty for all of them.`)
    }
    return null
}

/** What later steps can read from the result. */
export const redisFields = (action: RedisAction): [path: string, description: string][] => {
    switch (action) {
        case "get": return [["value", "The text saved under the key, or nothing when there is none"], ["json", "The value read as JSON (a number, list or object), when it is JSON"], ["exists", "true when the key is there"], ["ttl", "Seconds until the key expires, when it has an expiry"]]
        case "set": return [["saved", "true when it was saved (false when \"only if missing\" found the key already there)"], ["key", "The key it was saved under"]]
        case "delete": return [["deleted", "How many keys were removed"]]
        case "increment": return [["value", "The number after adding"], ["created", "true when the key was not there before"]]
        case "expire": return [["applied", "true when the key was there and its expiry was changed"]]
        case "list_push": return [["length", "How many items the list has now"]]
        case "list_pop": return [["value", "The item that was taken, or nothing when the list was empty"], ["json", "The item read as JSON, when it is JSON"], ["empty", "true when there was nothing to take"]]
        case "list_read": return [["items", "The items, as a list. Use it in a For each step."], ["length", "How many items the whole list has"], ["count", "How many were brought back"], ["truncated", "true when there are more than the most asked for"]]
        case "hash_set": return [["added", "How many fields were new (the others were changed)"]]
        case "hash_get": return [["fields", "The fields, by name"], ["count", "How many fields came back"], ["exists", "true when the key has fields"]]
        case "keys": return [["keys", "The matching keys, as a list. Use it in a For each step."], ["count", "How many were found"], ["truncated", "true when there are more than the most asked for"]]
        case "publish": return [["receivers", "How many listeners got the message"]]
    }
}

/** The line under the step on the canvas. */
export function describeRedis(data: RedisData) {
    if (redisProblem(data)) return "Double-click to set up"
    const first = data.key.split(/\r?\n/)[0]
    return `${actionInfo(data.action).label}: ${preview(first, 32)}`
}
