/**
 * For each node settings, shared by the editor (dialog, canvas label, output handles) and the
 * executor. How a loop runs is written up in documentation/LOOP_AND_WEBHOOK_NODES.md.
 */

/** Output handle ids. They are saved as each connection's `fromOutput`, so don't rename them. */
export const EACH_OUTPUT = "each"
export const DONE_OUTPUT = "done"
export const LOOP_OUTPUTS = [EACH_OUTPUT, DONE_OUTPUT] as const

export const DEFAULT_ITEM_NAME = "item"
/** Names the loop sets for itself, so an item can't be called one of them. */
export const RESERVED_NAMES = ["loop", "lastError"]
/** More than this is refused before anything runs. One run also has a step limit, see inngest/functions.ts. */
export const MAX_ITEMS = 1000

export type ItemErrorMode = "stop" | "continue"

export type ForEachData = {
    /** What to go through: a variable holding a list, like {{googleSheet.rows}}, or items typed one per line. */
    items: string
    /** The variable that holds the current item inside the loop. */
    itemName: string
    /** "stop" fails the loop on the first item that fails; "continue" skips that item and carries on. */
    onItemError: ItemErrorMode
    /** Only go through this many items, for testing on a few before running them all. Null: all of them. */
    limit: number | null
}

const VARIABLE_NAME = /^[A-Za-z_$][A-Za-z0-9_$]*$/
export const HAS_VARIABLE = /\{\{[^}]+\}\}/
/**
 * A field that is exactly one {{variable}}: the loop then uses the variable's own value. This is the
 * rule of SINGLE_VARIABLE in if-else/evaluate.ts, which the server follows; here it only picks the
 * hint the dialog shows.
 */
export const WHOLE_VARIABLE = /^\s*\{\{\s*([A-Za-z_$][\w$]*(?:\.(?:[\w$]+|\[[^\]]+\]))*)\s*\}\}\s*$/

const SEPARATORS = /\r?\n|[,;]/

/**
 * Items typed into the list setting (or text a variable filled in). A JSON list ("[1, 2]") is that
 * list; any other text is split at line breaks, commas and semicolons, so "a@x.com, b@y.com" and one
 * address per line both work. Spaces around items and blank items are dropped.
 */
export function typedItems(raw: string): unknown[] {
    const text = raw.trim()
    if (!text) return []
    if (text.startsWith("[")) {
        try {
            const parsed: unknown = JSON.parse(text)
            if (Array.isArray(parsed)) return parsed
        } catch {
            // Not JSON after all: typed items, below.
        }
    }
    return text.split(SEPARATORS).map((part) => part.trim()).filter(Boolean)
}

const text = (value: unknown) => (typeof value === "string" ? value : "")

/** Reads saved node data; a node that was never set up gets the defaults. */
export function toForEachData(data: unknown): ForEachData {
    const saved = (data && typeof data === "object" ? data : {}) as Partial<Record<keyof ForEachData, unknown>>
    const limit = typeof saved.limit === "number" && Number.isInteger(saved.limit) && saved.limit > 0 ? saved.limit : null
    return {
        items: text(saved.items),
        itemName: text(saved.itemName).trim() || DEFAULT_ITEM_NAME,
        onItemError: saved.onItemError === "continue" ? "continue" : "stop",
        limit,
    }
}

export type ForEachField = "items" | "itemName" | "limit"

/** What is wrong with each setting; empty when the node can run. */
export function forEachErrors(data: ForEachData): Partial<Record<ForEachField, string>> {
    const errors: Partial<Record<ForEachField, string>> = {}
    if (!data.items.trim()) errors.items = "Choose what to loop over: a list from an earlier step, or items you type."
    if (!VARIABLE_NAME.test(data.itemName)) errors.itemName = "The item's name must use letters, numbers and underscores, and start with a letter."
    else if (RESERVED_NAMES.includes(data.itemName)) errors.itemName = `"${data.itemName}" is used by the loop itself. Choose another name for the item.`
    if (data.limit !== null && (!Number.isInteger(data.limit) || data.limit < 1)) errors.limit = "Enter a whole number of items, or leave it empty to go through all of them."
    return errors
}

/** The first thing wrong with the settings, or undefined when the node can run. */
export const forEachProblem = (data: ForEachData): string | undefined => Object.values(forEachErrors(data))[0]

/** How far a running loop has got: items finished, how many it goes through (null while that isn't known), and how many of the finished ones failed. */
export type LoopProgress = { done: number; total: number | null; failed: number }

/** The line under a running loop on the canvas: "Item 12 of 87", "Item 12 of 87, 2 failed so far". The same words as the run console. */
export function describeLoopProgress({ done, total, failed }: LoopProgress) {
    const failures = failed ? `, ${failed.toLocaleString()} failed so far` : ""
    if (total === null) return done ? `${done.toLocaleString()} item${done === 1 ? "" : "s"} done${failures}` : "Starting…"
    // The item being worked on is the one after the last finished; the number never goes past the end.
    return `Item ${Math.min(done + 1, Math.max(total, 1)).toLocaleString()} of ${total.toLocaleString()}${failures}`
}

/** How much of a running loop is finished, 0 to 1; undefined while the size of the list isn't known (or is empty). */
export function loopFraction({ done, total }: LoopProgress) {
    return total && total > 0 ? Math.min(1, Math.max(0, done / total)) : undefined
}

/** "{{googleSheet.rows}}" reads as "googleSheet.rows" on the canvas. */
const plain = (value: string) => value.replace(/\{\{\s*([^}]+?)\s*\}\}/g, "$1").trim()

/** One line for the canvas, e.g. "Each item of googleSheet.rows". */
export function describeForEach(data: ForEachData) {
    if (forEachProblem(data)) return "Double-click to set up"
    const list = plain(data.items).replace(/\s+/g, " ")
    const source = HAS_VARIABLE.test(data.items) ? list : "a typed list"
    const shown = source.length > 30 ? `${source.slice(0, 29)}…` : source
    return data.limit ? `First ${data.limit} items of ${shown}` : `Each item of ${shown}`
}
