import "server-only"
import { clip } from "@/features/chat/failure"
import type { WorkflowContext } from "@/features/executions/types"
import { toText } from "../if-else/evaluate"
import { render, resolveTemplate } from "../modify/apply"
import type { NotionClient } from "./client"
import {
    MAX_QUERY_LIMIT, MAX_READ_CHARS, MAX_RESULT_BYTES, actionLabel, limitFor, operatorInfo, parseNotionId,
    usesDatabase, usesPage, usesProperties, type NotionData, type NotionOperator,
} from "./config"
import {
    NotionInputError, buildFilter, buildSort, clearedValue, findProperty, propertyValue, readFound, readPage, readSchema, richText,
} from "./properties"

/**
 * What each action of the Notion step asks for. A step is first planned from its settings and the run's data
 * (nothing is sent), then run against Notion. Written up in documentation/NOTION_NODE.md.
 *
 * - A value that came out empty never matches or empties anything by itself: a filter with no value stops the step,
 *   and a property whose variable was empty is left alone. Leaving a value box empty on purpose clears it.
 * - An action makes at most one change in Notion, in one request.
 */

type PlannedRow = { name: string; value: unknown; state: "set" | "clear" | "empty" }

export type NotionPlan = {
    config: NotionData
    databaseId: string
    pageId: string
    title: string
    /** The title box was filled in, but came out empty. */
    titleEmpty: boolean
    rows: PlannedRow[]
    content: string
    filters: { property: string; operator: NotionOperator; value: unknown }[]
    limit: number
    query: string
    /** What the history records for the step. It never holds the token. */
    summary: Record<string, unknown>
}

type Json = Record<string, unknown>
const asObject = (value: unknown): Json => (value && typeof value === "object" && !Array.isArray(value) ? value as Json : {})
const asList = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
const asText = (value: unknown) => (typeof value === "string" ? value : "")

const fail = (message: string): never => {
    throw new NotionInputError(message)
}

const isEmpty = (value: unknown) =>
    value === undefined || value === null || (typeof value === "string" && !value.trim()) || (Array.isArray(value) && !value.length)

/* ---------------------------------- planning ---------------------------------- */

export function planNotion(config: NotionData, context: WorkflowContext): NotionPlan {
    const { action } = config

    /** Text with its {{variables}} filled in. */
    const fill = (template: string, what: string) => {
        try {
            return render(template, context)
        } catch (error) {
            const reason = error instanceof Error ? error.message.split("\n")[0] : ""
            return fail(`A {{variable}} in ${what} could not be read. ${reason}`.trim())
        }
    }
    /** A field that is one variable keeps the variable's own value (a number, a list); anything else is text. */
    const value = (template: string) => resolveTemplate(template, context, fail)

    const reference = (template: string, kind: "page" | "database") => {
        const raw = value(template)
        // {{notion.first}} is a whole result: its ID is what is meant.
        const text = toText(asObject(raw).id ?? raw).trim()
        if (!text) return fail(`The ${kind} came out empty: a variable in it had no value.`)
        return parseNotionId(text, kind) ?? fail(`"${clip(text, 60)}" is not a ${kind}'s link or ID.`)
    }
    const databaseId = usesDatabase(config) ? reference(config.database, "database") : ""
    const pageId = usesPage(config) ? reference(config.page, "page") : ""

    const titled = (action === "create_page" || action === "update_page") && !!config.title.trim()
    const title = titled ? fill(config.title, "the title").trim() : ""
    if (action === "create_page" && !title) fail("The title came out empty: a variable in it had no value.")

    const rows: PlannedRow[] = usesProperties(config)
        ? config.properties.map((row) => {
            if (!row.value.trim()) return { name: row.name, value: undefined, state: "clear" }
            const filled = value(row.value)
            return isEmpty(filled) ? { name: row.name, value: undefined, state: "empty" } : { name: row.name, value: filled, state: "set" }
        })
        : []

    const writesText = action === "create_page" || action === "append_text"
    const content = writesText && config.content.trim() ? fill(config.content, "the text") : ""
    if (action === "append_text" && !content.trim()) fail("The text to add came out empty: a variable in it had no value.")

    const filters = action === "query_database"
        ? config.filters.map(({ property, operator, value: template }) => {
            if (!operatorInfo(operator).needsValue) return { property, operator, value: undefined }
            const filled = value(template)
            if (isEmpty(filled)) fail(`The filter on ${property} has no value: a variable in it was empty. The step stopped, because a filter with no value would match the wrong items.`)
            return { property, operator, value: filled }
        })
        : []

    const { fallback, max } = limitFor(action)
    let limit = fallback
    if ((action === "query_database" || action === "search") && config.limit) {
        const text = fill(config.limit, "the limit").trim()
        limit = /^\d{1,4}$/.test(text) ? Number(text) : 0
        if (limit < 1 || limit > max) fail(`The limit must be a number from 1 to ${max}, and it ${text ? `is "${clip(text, 30)}"` : "came out empty"}.`)
    }

    let query = ""
    if (action === "search" && config.query.trim()) {
        query = fill(config.query, "the search text").trim()
        if (!query) fail("The search text came out empty: a variable in it had no value. The step stopped, because an empty search finds everything.")
    }

    const short = (item: unknown) => clip(toText(item), 200)
    const summary: Record<string, unknown> = {
        action: actionLabel(action),
        ...(databaseId ? { database: databaseId } : {}),
        ...(pageId ? { page: pageId } : {}),
        ...(title ? { title } : {}),
        ...(rows.length ? {
            properties: Object.fromEntries(rows.map((row) => [row.name, row.state === "set" ? short(row.value) : row.state === "empty" ? "(empty, left as it is)" : action === "update_page" ? "(cleared)" : "(not set)"])),
        } : {}),
        ...(content ? { text: clip(content, 2000) } : {}),
        ...(filters.length ? { filters: filters.map((filter) => `${filter.property} ${operatorInfo(filter.operator).label}${filter.value === undefined ? "" : ` ${short(filter.value)}`}`), match: config.match } : {}),
        ...(action === "query_database" && config.sortBy ? { sort: `${config.sortBy}, ${config.sortDirection}` } : {}),
        ...(query ? { search: query } : {}),
        ...(action === "query_database" || action === "search" ? { limit } : {}),
    }

    return { config, databaseId, pageId, title, titleEmpty: titled && !title, rows, content, filters, limit, query, summary }
}

/* ---------------------------------- running ---------------------------------- */

type DataSource = { id: string; schema: ReturnType<typeof readSchema> }

async function readDataSource(notion: NotionClient, id: string): Promise<DataSource> {
    const source = await notion({ method: "GET", path: `/v1/data_sources/${encodeURIComponent(id)}`, about: "database" })
    return { id: asText(source.id) || id, schema: readSchema(source.properties) }
}

/**
 * Where a database keeps its items (its "data source") and which properties they have. The ID may be the
 * database's, from its link, or a data source's own, like the ones Search returns.
 */
async function findDataSource(notion: NotionClient, id: string, wanted: string): Promise<DataSource> {
    let database: Json
    try {
        database = await notion({ method: "GET", path: `/v1/databases/${id}`, about: "database" })
    } catch (error) {
        const kind = (error as { kind?: string }).kind
        if (kind !== "not_found" && kind !== "invalid") throw error
        try {
            return await readDataSource(notion, id)
        } catch (second) {
            const also = (second as { kind?: string }).kind
            // Neither: the first answer says what is wrong.
            throw also === "not_found" || also === "invalid" ? error : second
        }
    }
    const sources = asList(database.data_sources).map((source) => ({ id: asText(asObject(source).id), name: asText(asObject(source).name) })).filter((source) => source.id)
    if (!sources.length) fail("That database has no data source this step can read. Open it in Notion and check it, and that it is not a linked view of another database.")
    const listed = sources.map((source) => source.name).join(", ")
    if (!wanted && sources.length > 1) fail(`That database has ${sources.length} data sources (${clip(listed, 200)}). Put the name of the one to use in "Data source".`)
    const chosen = wanted ? sources.find((source) => source.name.toLowerCase() === wanted.toLowerCase() || source.id === wanted) : sources[0]
    if (!chosen) return fail(`That database has no data source called "${clip(wanted, 60)}". It has: ${clip(listed, 200)}.`)
    return readDataSource(notion, chosen.id)
}

async function createPage(plan: NotionPlan, notion: NotionClient) {
    const skipped = plan.rows.filter((row) => row.state === "empty").map((row) => row.name)
    let parent: Json
    let properties: Json

    if (plan.config.parentType === "page") {
        parent = { type: "page_id", page_id: plan.pageId }
        properties = { title: { title: richText(plan.title, "The title") } }
    } else {
        const source = await findDataSource(notion, plan.databaseId, plan.config.dataSource)
        const titleName = source.schema.find((property) => property.type === "title")?.name ?? "title"
        const entries: [string, unknown][] = [[titleName, { title: richText(plan.title, "The title") }]]
        for (const row of plan.rows) {
            const property = findProperty(source.schema, row.name)
            if (property.type === "title") fail(`${property.name} is the database's title: put it in the "Title" box and remove the property.`)
            if (row.state === "set") entries.push([property.name, propertyValue(property, row.value)])
        }
        parent = { type: "data_source_id", data_source_id: source.id }
        properties = Object.fromEntries(entries)
    }

    const page = await notion({
        method: "POST",
        path: "/v1/pages",
        write: true,
        about: plan.config.parentType === "page" ? "page" : "database",
        body: { parent, properties, ...(plan.content ? { markdown: plan.content, markdown_version: "v2" } : {}) },
    })
    return { ...readPage(page), ...(skipped.length ? { skipped } : {}) }
}

/** Notion's property IDs arrive percent-encoded, and the query string encodes them again. */
const decodeId = (id: string) => {
    try {
        return decodeURIComponent(id)
    } catch {
        return id
    }
}

async function queryDatabase(plan: NotionPlan, notion: NotionClient) {
    const source = await findDataSource(notion, plan.databaseId, plan.config.dataSource)
    const conditions = plan.filters.map((filter) => buildFilter(findProperty(source.schema, filter.property), filter.operator, filter.value))
    const filter = conditions.length > 1 ? { [plan.config.match === "any" ? "or" : "and"]: conditions } : conditions[0]
    const sort = buildSort(source.schema, plan.config.sortBy, plan.config.sortDirection)
    // An item comes back with only its title unless its properties are asked for. Up to 100 are, the title first.
    const wanted = [...source.schema]
        .sort((a, b) => Number(b.type === "title") - Number(a.type === "title"))
        .slice(0, 100)
        .map((property): [string, string] => ["filter_properties", decodeId(property.id)])

    const items: ReturnType<typeof readPage>[] = []
    let cursor = ""
    let more = false
    // The bound on requests guards against an answer that says there is more and sends nothing.
    for (let request = 0; request < MAX_QUERY_LIMIT / 100 + 2 && items.length < plan.limit; request++) {
        const answer = await notion({
            method: "POST",
            path: `/v1/data_sources/${encodeURIComponent(source.id)}/query`,
            query: wanted,
            about: "database",
            body: {
                ...(filter ? { filter } : {}),
                ...(sort ? { sorts: [sort] } : {}),
                page_size: Math.min(100, plan.limit - items.length),
                ...(cursor ? { start_cursor: cursor } : {}),
            },
        })
        items.push(...asList(answer.results).filter((item) => asObject(item).object === "page").map(readPage))
        cursor = answer.has_more === true ? asText(answer.next_cursor) : ""
        more = answer.has_more === true || asObject(answer.request_status).type === "incomplete"
        if (!cursor) break
    }
    const results = items.slice(0, plan.limit)
    return { results, count: results.length, first: results[0] ?? null, hasMore: more || items.length > results.length }
}

async function getPage(plan: NotionPlan, notion: NotionClient) {
    const page = readPage(await notion({ method: "GET", path: `/v1/pages/${plan.pageId}`, about: "page" }))
    if (!plan.config.includeContent) return page
    const answer = await notion({ method: "GET", path: `/v1/pages/${plan.pageId}/markdown`, about: "page" })
    const content = asText(answer.markdown)
    return { ...page, content: content.slice(0, MAX_READ_CHARS), contentTruncated: content.length > MAX_READ_CHARS || answer.truncated === true }
}

async function updatePage(plan: NotionPlan, notion: NotionClient) {
    const current = await notion({ method: "GET", path: `/v1/pages/${plan.pageId}`, about: "page" })
    // A page's own properties say what each one is, so the database need not be read.
    const schema = readSchema(current.properties)
    const inDatabase = ["data_source_id", "database_id"].includes(asText(asObject(current.parent).type))
    const where = inDatabase ? "this page's database" : "this page (it isn't in a database, so only its title can be changed)"

    const entries: [string, unknown][] = []
    const skipped = plan.titleEmpty ? ["title"] : []
    for (const row of plan.rows) {
        const property = findProperty(schema, row.name, where)
        if (property.type === "title" && plan.config.title.trim()) fail(`${property.name} is the page's title, which the "Title" box already sets. Use one of the two.`)
        if (row.state === "empty") skipped.push(property.name)
        else entries.push([property.name, row.state === "clear" ? clearedValue(property) : propertyValue(property, row.value)])
    }
    if (plan.title) {
        const titleName = schema.find((property) => property.type === "title")?.name ?? "title"
        entries.push([titleName, { title: richText(plan.title, "The title") }])
    }

    const extra = skipped.length ? { skipped } : {}
    if (!entries.length) return { ...readPage(current), changed: false, ...extra }
    const page = await notion({ method: "PATCH", path: `/v1/pages/${plan.pageId}`, write: true, about: "page", body: { properties: Object.fromEntries(entries) } })
    return { ...readPage(page), changed: true, ...extra }
}

async function appendText(plan: NotionPlan, notion: NotionClient) {
    const answer = await notion({
        method: "PATCH",
        path: `/v1/pages/${plan.pageId}/markdown`,
        write: true,
        about: "page",
        body: { markdown_version: "v2", type: "insert_content", insert_content: { content: plan.content, position: { type: plan.config.position } } },
    })
    // Notion says here what it could not keep as written, like a tag it does not know.
    const warnings = asList(answer.warnings)
        .map((warning) => asText(asObject(warning).message) || asText(asObject(warning).code) || toText(warning))
        .filter(Boolean)
        .slice(0, 10)
    return { id: asText(answer.id) || plan.pageId, appended: true, ...(warnings.length ? { warnings } : {}) }
}

async function search(plan: NotionPlan, notion: NotionClient) {
    const { searchFor, searchSort } = plan.config
    const answer = await notion({
        method: "POST",
        path: "/v1/search",
        body: {
            ...(plan.query ? { query: plan.query } : {}),
            ...(searchFor !== "all" ? { filter: { property: "object", value: searchFor === "database" ? "data_source" : "page" } } : {}),
            ...(searchSort === "recent" ? { sort: { timestamp: "last_edited_time", direction: "descending" } } : {}),
            page_size: plan.limit,
        },
    })
    const results = asList(answer.results).map(readFound).filter((item) => item.id).slice(0, plan.limit)
    return { results, count: results.length, first: results[0] ?? null, hasMore: answer.has_more === true }
}

/** For the actions that only read: a run can hold only so much. A change is never failed after it was made. */
function fits<T>(result: T): T {
    if (Buffer.byteLength(JSON.stringify(result)) > MAX_RESULT_BYTES) {
        fail(`That is more than a step can keep (${MAX_RESULT_BYTES / 1024 / 1024} MB). Ask for fewer items.`)
    }
    return result
}

export async function runNotionPlan(plan: NotionPlan, notion: NotionClient): Promise<Record<string, unknown>> {
    switch (plan.config.action) {
        case "create_page": return createPage(plan, notion)
        case "query_database": return fits(await queryDatabase(plan, notion))
        case "get_page": return fits(await getPage(plan, notion))
        case "update_page": return updatePage(plan, notion)
        case "append_text": return appendText(plan, notion)
        case "search": return fits(await search(plan, notion))
    }
}
