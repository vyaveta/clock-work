import { preview } from "@/features/chat/failure"
import { resultNameProblem, textOf } from "@/features/chat/rules"
import { HAS_VARIABLE } from "../for-each/config"

/**
 * Notion settings, shared by the dialog, the canvas card and the run. Written up in documentation/NOTION_NODE.md;
 * keep the two in step. Nothing here talks to Notion.
 */

/** An integration's token: "ntn_…", or "secret_…" for older ones. A loose check only. */
export const NOTION_TOKEN_PATTERN = /^(?:ntn|secret)_[A-Za-z0-9]{20,}$/

export const maskNotionToken = (token: string) => {
    const prefix = token.match(/^(?:ntn|secret)_/)?.[0] ?? token.slice(0, 3)
    return token.length >= prefix.length + 12 ? `${prefix}…${token.slice(-4)}` : "…"
}

export type NotionAction = "create_page" | "query_database" | "get_page" | "update_page" | "append_text" | "search"

export const NOTION_ACTIONS: { value: NotionAction; label: string; description: string }[] = [
    { value: "create_page", label: "Add a page or item", description: "A new item in a database, or a new page inside a page." },
    { value: "query_database", label: "Query a database", description: "Find a database's items, with filters and an order." },
    { value: "get_page", label: "Get a page", description: "Read a page's properties and its text." },
    { value: "update_page", label: "Update a page", description: "Change a page's title or its database properties." },
    { value: "append_text", label: "Add text to a page", description: "Write text at the end or the start of a page." },
    { value: "search", label: "Search", description: "Find pages and databases by their title." },
]

export const actionLabel = (action: NotionAction) => NOTION_ACTIONS.find((item) => item.value === action)?.label ?? action

export type NotionOperator =
    | "equals" | "does_not_equal" | "contains" | "does_not_contain" | "starts_with" | "ends_with"
    | "greater_than" | "greater_than_or_equal_to" | "less_than" | "less_than_or_equal_to"
    | "before" | "after" | "on_or_before" | "on_or_after" | "is_empty" | "is_not_empty"

export const NOTION_OPERATORS: { value: NotionOperator; label: string; needsValue: boolean }[] = [
    { value: "equals", label: "is", needsValue: true },
    { value: "does_not_equal", label: "is not", needsValue: true },
    { value: "contains", label: "contains", needsValue: true },
    { value: "does_not_contain", label: "does not contain", needsValue: true },
    { value: "starts_with", label: "starts with", needsValue: true },
    { value: "ends_with", label: "ends with", needsValue: true },
    { value: "greater_than", label: "is greater than", needsValue: true },
    { value: "greater_than_or_equal_to", label: "is at least", needsValue: true },
    { value: "less_than", label: "is less than", needsValue: true },
    { value: "less_than_or_equal_to", label: "is at most", needsValue: true },
    { value: "before", label: "is before", needsValue: true },
    { value: "after", label: "is after", needsValue: true },
    { value: "on_or_before", label: "is on or before", needsValue: true },
    { value: "on_or_after", label: "is on or after", needsValue: true },
    { value: "is_empty", label: "is empty", needsValue: false },
    { value: "is_not_empty", label: "is not empty", needsValue: false },
]

export const operatorInfo = (operator: NotionOperator) => NOTION_OPERATORS.find((item) => item.value === operator) ?? NOTION_OPERATORS[0]

/** One database property and the value to give it. */
export type NotionRow = { id: string; name: string; value: string }
export type NotionFilter = { id: string; property: string; operator: NotionOperator; value: string }

export type NotionData = {
    variableName: string
    /** The saved integration token (a credential). */
    credentialId: string
    action: NotionAction
    /** Add a page or item: where it goes. */
    parentType: "database" | "page"
    /** A database's link or ID. May hold {{variables}}. */
    database: string
    /** Which data source to use, for a database that has more than one. */
    dataSource: string
    /** A page's link or ID. May hold {{variables}}. */
    page: string
    title: string
    properties: NotionRow[]
    /** Markdown: the new page's text, or the text to add. */
    content: string
    position: "end" | "start"
    /** Get a page: read its text too, not only its properties. */
    includeContent: boolean
    filters: NotionFilter[]
    match: "all" | "any"
    /** A property's name, "created_time", "last_edited_time", or empty. */
    sortBy: string
    sortDirection: "ascending" | "descending"
    /** A number, or a {{variable}} that holds one. Empty for the action's default. */
    limit: string
    query: string
    searchFor: "all" | "page" | "database"
    searchSort: "relevance" | "recent"
}

export const DEFAULT_NOTION: NotionData = {
    variableName: "notion",
    credentialId: "",
    action: "create_page",
    parentType: "database",
    database: "",
    dataSource: "",
    page: "",
    title: "",
    properties: [],
    content: "",
    position: "end",
    includeContent: true,
    filters: [],
    match: "all",
    sortBy: "",
    sortDirection: "descending",
    limit: "",
    query: "",
    searchFor: "all",
    searchSort: "relevance",
}

export const MAX_PROPERTIES = 50
export const MAX_FILTERS = 20
export const DEFAULT_QUERY_LIMIT = 50
export const MAX_QUERY_LIMIT = 500
export const DEFAULT_SEARCH_LIMIT = 20
export const MAX_SEARCH_LIMIT = 100
/** What can be typed into the text box. Variables filled in during a run may make it longer; Notion's own limit still applies. */
export const MAX_CONTENT_CHARS = 100_000
/** The longest page text kept in a run's data. */
export const MAX_READ_CHARS = 100_000
/** What one step may hand on: it is kept in the run, which can only hold so much. */
export const MAX_RESULT_BYTES = 2 * 1024 * 1024

const pick = <T extends string>(list: readonly T[], value: unknown, fallback: T): T => list.find((item) => item === value) ?? fallback
const countText = (value: unknown) => (typeof value === "number" ? String(value) : textOf(value).trim())

/** A list read from saved data: at most `max` items, each with an id that no other row has. */
function readRows<T extends { id: string }>(raw: unknown, max: number, read: (item: Record<string, unknown>) => Omit<T, "id">): T[] {
    const ids = new Set<string>()
    return (Array.isArray(raw) ? raw : []).slice(0, max).map((entry, index) => {
        const item = (entry && typeof entry === "object" ? entry : {}) as Record<string, unknown>
        // Ids only key the rows in the dialog; a missing or repeated one gets a stable stand-in.
        let id = textOf(item.id) || `row-${index}`
        if (ids.has(id)) id = `${id}-${index}`
        ids.add(id)
        return { id, ...read(item) } as T
    })
}

/** A step's saved settings, with anything missing or of the wrong kind replaced by the default. */
export function toNotionData(raw: unknown): NotionData {
    const data = raw && typeof raw === "object" ? raw as Record<string, unknown> : {}
    return {
        variableName: textOf(data.variableName, DEFAULT_NOTION.variableName),
        credentialId: textOf(data.credentialId),
        action: pick(NOTION_ACTIONS.map((item) => item.value), data.action, DEFAULT_NOTION.action),
        parentType: data.parentType === "page" ? "page" : "database",
        database: textOf(data.database).trim(),
        dataSource: textOf(data.dataSource).trim(),
        page: textOf(data.page).trim(),
        title: textOf(data.title),
        properties: readRows<NotionRow>(data.properties, MAX_PROPERTIES, (item) => ({ name: textOf(item.name).trim(), value: textOf(item.value) })),
        content: textOf(data.content),
        position: data.position === "start" ? "start" : "end",
        includeContent: data.includeContent !== false,
        filters: readRows<NotionFilter>(data.filters, MAX_FILTERS, (item) => ({
            property: textOf(item.property).trim(),
            operator: pick(NOTION_OPERATORS.map((operator) => operator.value), item.operator, "equals"),
            value: textOf(item.value),
        })),
        match: data.match === "any" ? "any" : "all",
        sortBy: textOf(data.sortBy).trim(),
        sortDirection: data.sortDirection === "ascending" ? "ascending" : "descending",
        limit: countText(data.limit),
        query: textOf(data.query),
        searchFor: pick(["all", "page", "database"] as const, data.searchFor, "all"),
        searchSort: data.searchSort === "recent" ? "recent" : "relevance",
    }
}

export const blankRow = (id: string): NotionRow => ({ id, name: "", value: "" })
export const blankFilter = (id: string): NotionFilter => ({ id, property: "", operator: "equals", value: "" })

type Shape = Pick<NotionData, "action" | "parentType">

/** Which settings an action reads, so the dialog and the checks ask the same questions. */
export const usesDatabase = (data: Shape) => data.action === "query_database" || (data.action === "create_page" && data.parentType === "database")
export const usesPage = (data: Shape) => data.action === "get_page" || data.action === "update_page" || data.action === "append_text" || (data.action === "create_page" && data.parentType === "page")
export const usesProperties = (data: Shape) => data.action === "update_page" || (data.action === "create_page" && data.parentType === "database")
export const limitFor = (action: NotionAction) => action === "search" ? { fallback: DEFAULT_SEARCH_LIMIT, max: MAX_SEARCH_LIMIT } : { fallback: DEFAULT_QUERY_LIMIT, max: MAX_QUERY_LIMIT }

/** The names the dialog uses for a row's inputs. */
export const rowField = (id: string, part: "name" | "value") => `row:${id}:${part}`
export const filterField = (id: string, part: "property" | "value") => `filter:${id}:${part}`

/* ---------------------------------- links and IDs ---------------------------------- */

const ID_AT_END = /(?:[0-9a-f]{32}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i
const WHOLE_ID = /^(?:[0-9a-f]{32}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i
const NOTION_HOST = /(?:^|\.)notion\.(?:so|site|com)$/i

const dashed = (raw: string) => {
    const hex = raw.replace(/-/g, "").toLowerCase()
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/**
 * The ID in an ID (with or without dashes) or a Notion link, or null. A page's link may open it on top of a
 * database (…?v=…&p=<page>), so for a page the `p` part wins; for a database the address itself is used.
 */
export function parseNotionId(input: string, kind: "page" | "database"): string | null {
    const text = input.trim()
    if (WHOLE_ID.test(text)) return dashed(text)
    const address = /^https?:\/\//i.test(text) ? text : /^(?:[a-z0-9-]+\.)*notion\.(?:so|site|com)\//i.test(text) ? `https://${text}` : null
    if (!address) return null
    let url: URL
    try {
        url = new URL(address)
    } catch {
        return null
    }
    if (!NOTION_HOST.test(url.hostname)) return null
    const peek = url.searchParams.get("p")
    if (kind === "page" && peek && WHOLE_ID.test(peek)) return dashed(peek)
    const last = url.pathname.split("/").filter(Boolean).at(-1) ?? ""
    const found = ID_AT_END.exec(last)
    return found ? dashed(found[0]) : null
}

/* ---------------------------------- checks ---------------------------------- */

export type NotionProblem = { field: string; message: string }

const LINK_HINT = "That isn't a Notion link or ID. In Notion, open it, choose ••• → Copy link, and paste that."

/** The first thing wrong with a step's settings, or null. Variables are only known during a run, so they pass here. */
export function notionProblem(data: NotionData): NotionProblem | null {
    const problem = (field: string, message: string) => ({ field, message })
    const name = resultNameProblem(data.variableName)
    if (name) return problem("variableName", name)
    if (!data.credentialId) return problem("credentialId", "Choose the Notion integration to use.")

    if (usesDatabase(data)) {
        if (!data.database) return problem("database", "Paste the database's link or ID.")
        if (!HAS_VARIABLE.test(data.database) && !parseNotionId(data.database, "database")) return problem("database", LINK_HINT)
    }
    if (usesPage(data)) {
        if (!data.page) return problem("page", "Paste the page's link or ID.")
        if (!HAS_VARIABLE.test(data.page) && !parseNotionId(data.page, "page")) return problem("page", LINK_HINT)
    }

    if (data.action === "create_page" && !data.title.trim()) return problem("title", "Give the page a title.")

    if (usesProperties(data)) {
        const seen = new Set<string>()
        for (const row of data.properties) {
            if (!row.name) return problem(rowField(row.id, "name"), "Name the property, as the database shows it.")
            const key = row.name.toLowerCase()
            if (seen.has(key)) return problem(rowField(row.id, "name"), `${row.name} is listed twice.`)
            seen.add(key)
        }
    }
    if (data.action === "update_page" && !data.title.trim() && !data.properties.length) {
        return problem("title", "Enter a new title, or add a property to change.")
    }

    if (data.action === "append_text" && !data.content.trim()) return problem("content", "Write the text to add.")
    if ((data.action === "append_text" || data.action === "create_page") && data.content.length > MAX_CONTENT_CHARS) {
        return problem("content", `That is too long. Keep it under ${MAX_CONTENT_CHARS.toLocaleString()} characters.`)
    }

    if (data.action === "query_database") {
        for (const filter of data.filters) {
            if (!filter.property) return problem(filterField(filter.id, "property"), "Name the property to compare.")
            if (operatorInfo(filter.operator).needsValue && !filter.value.trim()) {
                return problem(filterField(filter.id, "value"), "Enter the value to compare with, or a {{variable}}.")
            }
        }
    }

    if ((data.action === "query_database" || data.action === "search") && data.limit && !HAS_VARIABLE.test(data.limit)) {
        const { max, fallback } = limitFor(data.action)
        const limit = /^\d{1,4}$/.test(data.limit) ? Number(data.limit) : 0
        if (limit < 1 || limit > max) return problem("limit", `Enter a number from 1 to ${max}, or leave it empty for ${fallback}.`)
    }
    return null
}

/* ---------------------------------- what comes back ---------------------------------- */

/** What later steps can read, for each action. */
export function notionFields(data: Pick<NotionData, "action">): [path: string, description: string][] {
    const page: [string, string][] = [
        ["id", "The page's ID"],
        ["url", "A link to the page"],
        ["title", "Its title"],
        ["properties", "Its properties by name, like properties.Status or properties.[Due date]"],
    ]
    switch (data.action) {
        case "create_page": return page
        case "update_page": return [...page, ["changed", "false when every value came out empty, so nothing was sent"]]
        case "get_page": return [...page, ["content", "The page's text, as Markdown"], ["createdTime", "When it was made"], ["lastEditedTime", "When it was last changed"]]
        case "query_database": return [
            ["results", "The items found, as a list. Use it in a For each item step."],
            ["count", "How many came back"],
            ["first", "The first item (or nothing): first.url, first.properties.Status"],
            ["hasMore", "true when more items match than were returned"],
        ]
        case "search": return [
            ["results", "What was found: each has id, type, title and url"],
            ["count", "How many came back"],
            ["first", "The first one (or nothing): first.id, first.url"],
            ["hasMore", "true when there is more than was returned"],
        ]
        case "append_text": return [["id", "The page's ID"], ["appended", "true when Notion took the text"]]
    }
}

/** The line under the step on the canvas. */
export function describeNotion(data: NotionData) {
    if (notionProblem(data)) return "Double-click to set up"
    if (data.action === "create_page") return `${data.parentType === "page" ? "New page" : "New item"}: ${preview(data.title, 36)}`
    if (data.action === "search" && data.query.trim()) return `Search: ${preview(data.query, 36)}`
    return actionLabel(data.action)
}
