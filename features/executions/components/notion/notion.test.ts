/**
 * The Notion step against a stand-in for Notion's API: no network, no database, no real time passing. It checks
 * what is sent and what is made of the answers, not that Notion really behaves this way.
 */
import assert from "node:assert/strict"
import { test } from "node:test"
import { NonRetriableError, RetryAfterError } from "inngest"
import { describeCredential, hintFor } from "@/features/credentials/credential-types"
import type { NodeExecutorParams } from "@/features/executions/types"
import { getUpstreamVariables } from "@/lib/workflow-variables"
import { planNotion, runNotionPlan } from "./actions"
import { NOTION_VERSION, NotionError, checkNotionToken, createNotionClient, type NotionErrorKind } from "./client"
import { describeNotion, notionProblem, parseNotionId, toNotionData, type NotionData } from "./config"
import { NotionInputError, buildFilter, buildSort, clearedValue, propertyValue, readProperty, readSchema, richText, toDateValue } from "./properties"
import { runNotionStep, toStepError } from "./step"

/* ---------------------------------- a stand-in Notion ---------------------------------- */

type Call = { method: string; path: string; query: [string, string][]; headers: Record<string, string>; body?: Record<string, unknown> }
type Reply = { status?: number; body?: unknown; headers?: Record<string, string>; fail?: boolean }

/** Answers by "METHOD /path". A list is answered in turn, repeating its last. Anything else is "not found". */
function fakeNotion(routes: Record<string, Reply | Reply[]>) {
    const calls: Call[] = []
    const answered = new Map<string, number>()
    const fetcher = (async (input: string | URL, init?: RequestInit) => {
        const url = new URL(String(input))
        assert.equal(url.origin, "https://api.notion.com")
        const call: Call = {
            method: init?.method ?? "GET",
            path: url.pathname,
            query: [...url.searchParams],
            headers: Object.fromEntries(new Headers(init?.headers)),
            body: init?.body ? JSON.parse(String(init.body)) : undefined,
        }
        calls.push(call)
        const key = `${call.method} ${call.path}`
        const route = routes[key] ?? { status: 404, body: { object: "error", status: 404, code: "object_not_found", message: "Could not find it." } }
        const index = answered.get(key) ?? 0
        answered.set(key, index + 1)
        const reply = Array.isArray(route) ? route[Math.min(index, route.length - 1)] : route
        if (reply.fail) throw new TypeError("fetch failed")
        return new Response(JSON.stringify(reply.body ?? {}), { status: reply.status ?? 200, headers: reply.headers })
    }) as typeof fetch
    return { fetcher, calls, sent: () => calls.map((call) => `${call.method} ${call.path}`) }
}

function fakeClock() {
    let time = 1_000_000
    const sleeps: number[] = []
    return { sleeps, now: () => time, sleep: async (ms: number) => { sleeps.push(ms); time += ms } }
}

let tokens = 0
/** A token of its own for each client, since requests are spaced out per token. */
const newToken = () => `ntn_${String(++tokens).padStart(40, "0")}`

function setUp(routes: Record<string, Reply | Reply[]>) {
    const notion = fakeNotion(routes)
    const clock = fakeClock()
    return { notion, clock, client: createNotionClient(newToken(), { fetch: notion.fetcher, now: clock.now, sleep: clock.sleep }) }
}

const DATABASE = "11111111-1111-1111-1111-111111111111"
const SOURCE = "22222222-2222-2222-2222-222222222222"
const PAGE = "33333333-3333-3333-3333-333333333333"
const USER = "44444444-4444-4444-4444-444444444444"
const PAGE_LINK = "https://www.notion.so/team/Buy-milk-33333333333333333333333333333333"

const PROPERTIES = {
    Status: { id: "a%3Db", name: "Status", type: "status", status: { options: [{ name: "Not started" }, { name: "Done" }] } },
    Name: { id: "title", name: "Name", type: "title", title: {} },
    Tags: { id: "tags", name: "Tags", type: "multi_select", multi_select: { options: [] } },
    Due: { id: "due", name: "Due", type: "date", date: {} },
    Price: { id: "price", name: "Price", type: "number", number: {} },
    Paid: { id: "paid", name: "Paid", type: "checkbox", checkbox: {} },
    Owner: { id: "own", name: "Owner", type: "people", people: {} },
    Total: { id: "tot", name: "Total", type: "formula", formula: {} },
}

const DATABASE_ROUTES: Record<string, Reply> = {
    [`GET /v1/databases/${DATABASE}`]: { body: { object: "database", data_sources: [{ id: SOURCE, name: "Tasks" }] } },
    [`GET /v1/data_sources/${SOURCE}`]: { body: { object: "data_source", id: SOURCE, properties: PROPERTIES } },
}

const pageAnswer = (title = "Buy milk", parent: object = { type: "data_source_id", data_source_id: SOURCE }) => ({
    object: "page",
    id: PAGE,
    url: PAGE_LINK,
    created_time: "2026-12-20T10:00:00.000Z",
    last_edited_time: "2026-12-21T10:00:00.000Z",
    in_trash: false,
    parent,
    properties: {
        Name: { id: "title", type: "title", title: [{ plain_text: title }] },
        Status: { id: "a%3Db", type: "status", status: { name: "Done" } },
        Price: { id: "price", type: "number", number: 3 },
        Tags: { id: "tags", type: "multi_select", multi_select: [] },
    },
})

const settings = (changes: Partial<NotionData>) => toNotionData({ credentialId: "cred", ...changes })

async function runAction(changes: Partial<NotionData>, routes: Record<string, Reply | Reply[]>, context: Record<string, unknown> = {}) {
    const { notion, client } = setUp(routes)
    const config = settings(changes)
    assert.equal(notionProblem(config), null)
    const plan = planNotion(config, context)
    const result = await runNotionPlan(plan, client)
    return { result, plan, calls: notion.calls, sent: notion.sent() }
}

const failsAs = (kind: NotionErrorKind, words?: RegExp) => (error: unknown) => {
    assert.ok(error instanceof NotionError, String(error))
    assert.equal(error.kind, kind)
    if (words) assert.match(error.message, words)
    return true
}

const inputError = (words: RegExp) => (error: unknown) => {
    assert.ok(error instanceof NotionInputError, String(error))
    assert.match(error.message, words)
    return true
}

/* ---------------------------------- settings ---------------------------------- */

test("a link or an ID gives the ID", () => {
    const hex = "0123456789abcdef0123456789ABCDEF"
    const id = "01234567-89ab-cdef-0123-456789abcdef"
    assert.equal(parseNotionId(hex, "page"), id)
    assert.equal(parseNotionId(` ${id} `, "database"), id)
    assert.equal(parseNotionId(`https://www.notion.so/team/My-page-${hex}`, "page"), id)
    assert.equal(parseNotionId(`notion.so/${hex}?pvs=4`, "page"), id)
    assert.equal(parseNotionId(`https://acme.notion.site/${hex}`, "page"), id)
    assert.equal(parseNotionId(`https://app.notion.com/p/Title-${hex}`, "page"), id)
    // A page opened on top of a database: the database is in the address, the page in ?p=.
    const peek = `https://www.notion.so/team/${hex}?v=${"a".repeat(32)}&p=${"b".repeat(32)}`
    assert.equal(parseNotionId(peek, "database"), id)
    assert.equal(parseNotionId(peek, "page"), "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb")
    for (const bad of ["", "my page", "123", `https://example.com/${hex}`, `https://notion.so.example.com/${hex}`, "https://www.notion.so/team/My-page"]) {
        assert.equal(parseNotionId(bad, "page"), null, bad)
    }
})

test("settings that can't work are named, variables pass, and anything odd in saved data is replaced", () => {
    const field = (changes: Partial<NotionData>) => notionProblem(settings(changes))?.field
    assert.equal(notionProblem(toNotionData({}))?.field, "credentialId")
    assert.equal(field({ action: "create_page" }), "database")
    assert.equal(field({ action: "create_page", database: "nope", title: "x" }), "database")
    assert.equal(field({ action: "create_page", database: "{{db}}" }), "title")
    assert.equal(field({ action: "create_page", parentType: "page", title: "x" }), "page")
    assert.equal(field({ action: "update_page", page: PAGE }), "title")
    assert.equal(field({ action: "append_text", page: PAGE }), "content")
    assert.equal(field({ action: "query_database", database: DATABASE, filters: [{ id: "f", property: "Status", operator: "equals", value: "" }] }), "filter:f:value")
    assert.equal(field({ action: "query_database", database: DATABASE, filters: [{ id: "f", property: "Status", operator: "is_empty", value: "" }] }), undefined)
    assert.equal(field({ action: "query_database", database: DATABASE, limit: "501" }), "limit")
    assert.equal(field({ action: "search", limit: "101" }), "limit")
    assert.equal(field({ action: "search", limit: "{{n}}" }), undefined)
    assert.equal(field({ action: "create_page", database: DATABASE, title: "x", properties: [{ id: "a", name: "Tags", value: "" }, { id: "b", name: "tags", value: "" }] }), "row:b:name")

    const odd = toNotionData({ action: "drop_everything", variableName: 7, filters: "x", properties: [null, { id: "a" }, { id: "a" }], position: "middle" })
    assert.equal(odd.action, "create_page")
    assert.equal(odd.variableName, "notion")
    assert.deepEqual(odd.filters, [])
    assert.equal(new Set(odd.properties.map((row) => row.id)).size, 3)
    assert.equal(odd.position, "end")
    assert.equal(describeNotion(odd), "Double-click to set up")
    assert.equal(describeNotion(settings({ database: DATABASE, title: "Order {{order.id}}" })), "New item: Order {{order.id}}")
})

test("later steps are offered what the action gives back", () => {
    const node = (id: string, data: object) => ({ id, type: "NOTION", position: { x: 0, y: 0 }, data: data as Record<string, unknown> })
    const variables = getUpstreamVariables("b", [node("a", { action: "query_database", variableName: "tasks" }), node("b", {})], [{ id: "e", source: "a", target: "b" }])
    assert.deepEqual(variables.map((variable) => variable.path), ["tasks.results", "tasks.count", "tasks.first", "tasks.hasMore"])
})

test("a saved token is shown by its ends and the workspace it belongs to", () => {
    const token = `ntn_${"x".repeat(40)}9aZx`
    assert.equal(hintFor("NOTION", token), "ntn_…9aZx")
    assert.equal(hintFor("NOTION", "ntn_short"), "…")
    assert.equal(describeCredential("NOTION", { accountName: "Acme", hint: "ntn_…9aZx" }), "Acme · ntn_…9aZx")
})

/* ---------------------------------- values ---------------------------------- */

test("long text is cut into pieces Notion takes, without splitting a character", () => {
    const text = "a".repeat(1999) + "😀" + "b".repeat(2100)
    const pieces = richText(text).map((piece) => piece.text.content)
    assert.ok(pieces.every((piece) => piece.length <= 2000))
    assert.equal(pieces.join(""), text)
    assert.equal(pieces[0].length, 1999)
    assert.deepEqual(richText(""), [])
    assert.throws(() => richText("a".repeat(200_001)), inputError(/too long/))
})

test("each property type is sent in Notion's shape", () => {
    const schema = readSchema(PROPERTIES)
    const value = (name: string, raw: unknown) => propertyValue(schema.find((property) => property.name === name)!, raw)
    const of = (type: string, raw: unknown) => propertyValue({ name: "P", id: "p", type }, raw)
    assert.deepEqual(value("Status", "done"), { status: { name: "Done" } })
    assert.throws(() => value("Status", "Later"), inputError(/no option called "Later".*Not started, Done/))
    assert.deepEqual(value("Tags", "a, b\nc, a"), { multi_select: [{ name: "a" }, { name: "b" }, { name: "c" }] })
    assert.deepEqual(value("Tags", ["x", { name: "y" }]), { multi_select: [{ name: "x" }, { name: "y" }] })
    assert.deepEqual(value("Price", "1,234.5"), { number: 1234.5 })
    assert.throws(() => value("Price", "a lot"), inputError(/needs a number/))
    assert.deepEqual(value("Paid", "no"), { checkbox: false })
    assert.deepEqual(value("Owner", USER), { people: [{ object: "user", id: USER }] })
    assert.throws(() => value("Owner", "sam@example.com"), inputError(/user IDs/))
    assert.throws(() => value("Total", "1"), inputError(/formula.*can't set/))
    assert.deepEqual(of("select", "High"), { select: { name: "High" } })
    assert.throws(() => of("select", "a,b"), inputError(/comma/))
    assert.deepEqual(of("relation", [{ id: PAGE }]), { relation: [{ id: PAGE }] })
    assert.deepEqual(of("relation", PAGE_LINK), { relation: [{ id: PAGE }] })
    assert.deepEqual(of("files", "https://example.com/a/report.pdf?x=1"), { files: [{ name: "report.pdf", type: "external", external: { url: "https://example.com/a/report.pdf?x=1" } }] })
    assert.deepEqual(of("url", " https://example.com "), { url: "https://example.com" })
    assert.deepEqual(clearedValue({ name: "P", id: "p", type: "date" }), { date: null })
    assert.deepEqual(clearedValue({ name: "P", id: "p", type: "people" }), { people: [] })
})

test("dates, ranges and timestamps", () => {
    assert.deepEqual(toDateValue("2026-12-31"), { start: "2026-12-31" })
    assert.deepEqual(toDateValue("2026-12-31 14:30+0530"), { start: "2026-12-31T14:30+05:30" })
    assert.deepEqual(toDateValue("2026-01-05/2026-01-09"), { start: "2026-01-05", end: "2026-01-09" })
    assert.deepEqual(toDateValue("2026-01-05 to 2026-01-09"), { start: "2026-01-05", end: "2026-01-09" })
    assert.deepEqual(toDateValue(1767225600), { start: "2026-01-01T00:00:00.000Z" })
    assert.deepEqual(toDateValue({ start: "2026-01-05", end: null }), { start: "2026-01-05" })
    for (const bad of ["tomorrow", "31/12/2026", "2026-02-30", "2026-1-5", ""]) assert.equal(toDateValue(bad), null, bad)
})

test("filters and sorting follow the property's type", () => {
    const schema = readSchema(PROPERTIES)
    const property = (name: string) => schema.find((item) => item.name === name)!
    assert.deepEqual(buildFilter(property("Due"), "on_or_before", "one week from now"), { property: "Due", date: { on_or_before: "one_week_from_now" } })
    assert.deepEqual(buildFilter(property("Price"), "greater_than", "5"), { property: "Price", number: { greater_than: 5 } })
    assert.deepEqual(buildFilter(property("Tags"), "is_empty", undefined), { property: "Tags", multi_select: { is_empty: true } })
    assert.deepEqual(buildFilter({ name: "Made", id: "m", type: "created_time" }, "after", "2026-01-01"), { timestamp: "created_time", created_time: { after: "2026-01-01" } })
    assert.throws(() => buildFilter(property("Price"), "contains", "5"), inputError(/can't be compared with "contains"/))
    assert.throws(() => buildFilter(property("Total"), "equals", "5"), inputError(/can't filter on/))
    assert.deepEqual(buildSort(schema, "due", "ascending"), { property: "Due", direction: "ascending" })
    assert.deepEqual(buildSort(schema, "last edited time", "descending"), { timestamp: "last_edited_time", direction: "descending" })
    assert.equal(buildSort(schema, " ", "ascending"), null)
    assert.throws(() => buildSort(schema, "Nope", "ascending"), inputError(/no property called "Nope"/))
})

test("properties are read back as plain values", () => {
    assert.equal(readProperty({ type: "rich_text", rich_text: [{ plain_text: "a" }, { plain_text: "b" }] }), "ab")
    assert.equal(readProperty({ type: "date", date: { start: "2026-01-01", end: "2026-01-02" } }), "2026-01-01/2026-01-02")
    assert.equal(readProperty({ type: "select", select: null }), null)
    assert.deepEqual(readProperty({ type: "people", people: [{ name: "Sam" }, { id: USER }] }), ["Sam", USER])
    assert.equal(readProperty({ type: "formula", formula: { type: "number", number: 4 } }), 4)
    assert.deepEqual(readProperty({ type: "rollup", rollup: { type: "array", array: [{ type: "number", number: 1 }] } }), [1])
    assert.equal(readProperty({ type: "unique_id", unique_id: { prefix: "T", number: 7 } }), "T-7")
    assert.equal(readProperty({ type: "something_new", something_new: {} }), null)
})

/* ---------------------------------- the client ---------------------------------- */

test("requests carry the token and the version, and are spaced out", async () => {
    const { notion, clock, client } = setUp({ "GET /v1/users/me": { body: { object: "user" } }, "POST /v1/search": { body: { results: [] } } })
    await client({ method: "GET", path: "/v1/users/me" })
    await client({ method: "POST", path: "/v1/search", body: { query: "x" } })
    const [first, second] = notion.calls
    assert.match(first.headers.authorization, /^Bearer ntn_/)
    assert.equal(first.headers["notion-version"], NOTION_VERSION)
    assert.equal(NOTION_VERSION, "2026-12-01")
    assert.equal(first.headers["content-type"], undefined)
    assert.equal(second.headers["content-type"], "application/json")
    assert.deepEqual(clock.sleeps, [350])
})

test("when Notion says slow down, its Retry-After is waited for, also before a change", async () => {
    const limited = { status: 429, headers: { "Retry-After": "2" }, body: { code: "rate_limited" } }
    const { notion, clock, client } = setUp({ "POST /v1/pages": [limited, { body: { id: PAGE } }] })
    assert.deepEqual(await client({ method: "POST", path: "/v1/pages", body: {}, write: true }), { id: PAGE })
    assert.equal(notion.calls.length, 2)
    assert.deepEqual(clock.sleeps, [2000])
})

test("a long wait is handed back instead of slept through", async () => {
    const { notion, clock, client } = setUp({ "GET /v1/users/me": { status: 429, headers: { "Retry-After": "60" } } })
    await assert.rejects(client({ method: "GET", path: "/v1/users/me" }), (error: unknown) => failsAs("rate_limited")(error) && (error as NotionError).retryAfterMs === 60_000)
    assert.equal(notion.calls.length, 1)
    assert.deepEqual(clock.sleeps, [])
    // And the next request of the same token doesn't go early.
    await assert.rejects(client({ method: "GET", path: "/v1/users/me" }), failsAs("rate_limited"))
    assert.equal(notion.calls.length, 1)
})

test("a read is tried again after a server error; a change never is", async () => {
    const reading = setUp({ "GET /v1/users/me": [{ status: 503 }, { body: { ok: 1 } }] })
    assert.deepEqual(await reading.client({ method: "GET", path: "/v1/users/me" }), { ok: 1 })
    assert.equal(reading.notion.calls.length, 2)

    for (const reply of [{ status: 503 }, { fail: true }]) {
        const writing = setUp({ "POST /v1/pages": reply })
        await assert.rejects(writing.client({ method: "POST", path: "/v1/pages", body: {}, write: true }), (error: unknown) => (error as NotionError).maybeApplied && /may or may not/.test((error as Error).message))
        assert.equal(writing.notion.calls.length, 1)
    }

    const down = setUp({ "GET /v1/users/me": { fail: true } })
    await assert.rejects(down.client({ method: "GET", path: "/v1/users/me" }), failsAs("network", /Could not reach/))
    assert.equal(down.notion.calls.length, 2)
})

test("errors say what to do", async () => {
    const ask = async (reply: Reply, about?: "page" | "database") => setUp({ "GET /v1/x": reply }).client({ method: "GET", path: "/v1/x", about })
    await assert.rejects(ask({ status: 404 }, "database"), failsAs("not_found", /that database, or the integration has not been given access.*••• \(top right\) → Connections/))
    await assert.rejects(ask({ status: 401 }), failsAs("auth", /token/))
    await assert.rejects(ask({ status: 403, body: { code: "restricted_resource" } }), failsAs("forbidden", /capability/))
    await assert.rejects(ask({ status: 403, body: { additional_data: { block_limit: 1000 } } }), failsAs("block_limit", /blocks/))
    await assert.rejects(ask({ status: 429, body: { additional_data: { rate_limit_reason: "public_api_request_blocked" } } }), failsAs("forbidden", /blocking/))
    await assert.rejects(ask({ status: 400, body: { message: "body failed validation" } }), failsAs("invalid", /body failed validation/))
    const { notion, client } = setUp({})
    await assert.rejects(client({ method: "POST", path: "/v1/pages", body: { markdown: "a".repeat(600_000) }, write: true }), failsAs("too_large"))
    assert.equal(notion.calls.length, 0)
})

test("saving a token asks Notion whose it is", async () => {
    const check = (reply: Reply) => {
        const notion = fakeNotion({ "GET /v1/users/me": reply })
        const clock = fakeClock()
        return checkNotionToken(newToken(), { fetch: notion.fetcher, now: clock.now, sleep: clock.sleep })
    }
    assert.deepEqual(await check({ body: { object: "user", type: "bot", bot: { workspace_name: "Acme" } } }), { ok: true, workspace: "Acme" })
    const refused = await check({ status: 401 })
    assert.equal(!refused.ok && refused.definitive, true)
    const unsure = await check({ status: 500 })
    assert.equal(!unsure.ok && !unsure.definitive, true)
})

/* ---------------------------------- the actions ---------------------------------- */

test("add an item to a database: the schema decides each property's shape", async () => {
    const { result, sent, calls, plan } = await runAction(
        {
            action: "create_page", database: DATABASE, title: "Order {{order.id}}", content: "## Order {{order.id}}",
            properties: [
                { id: "1", name: "status", value: "done" }, { id: "2", name: "Tags", value: "{{order.tags}}" }, { id: "3", name: "Due", value: "{{order.due}}" },
                { id: "4", name: "Price", value: "{{order.id}}" }, { id: "5", name: "Paid", value: "yes" }, { id: "6", name: "Owner", value: "{{order.missing}}" },
            ],
        },
        { ...DATABASE_ROUTES, "POST /v1/pages": { body: pageAnswer("Order 42") } },
        { order: { id: 42, tags: ["new", "web"], due: "2027-01-05" } },
    )
    assert.deepEqual(sent, [`GET /v1/databases/${DATABASE}`, `GET /v1/data_sources/${SOURCE}`, "POST /v1/pages"])
    assert.deepEqual(calls[2].body, {
        parent: { type: "data_source_id", data_source_id: SOURCE },
        properties: {
            Name: { title: [{ type: "text", text: { content: "Order 42" } }] },
            Status: { status: { name: "Done" } },
            Tags: { multi_select: [{ name: "new" }, { name: "web" }] },
            Due: { date: { start: "2027-01-05" } },
            Price: { number: 42 },
            Paid: { checkbox: true },
        },
        markdown: "## Order 42",
        markdown_version: "v2",
    })
    assert.equal(result.id, PAGE)
    assert.equal(result.title, "Order 42")
    assert.deepEqual(result.skipped, ["Owner"])
    assert.equal((plan.summary.properties as Record<string, string>).Owner, "(empty, left as it is)")
})

test("add a page inside a page: only a title and text", async () => {
    const { calls, sent } = await runAction({ action: "create_page", parentType: "page", page: PAGE_LINK, title: "Notes" }, { "POST /v1/pages": { body: pageAnswer("Notes") } })
    assert.deepEqual(sent, ["POST /v1/pages"])
    assert.deepEqual(calls[0].body, { parent: { type: "page_id", page_id: PAGE }, properties: { title: { title: [{ type: "text", text: { content: "Notes" } }] } } })
})

test("an ID from Search works as a database, and several data sources need a name", async () => {
    const direct = await runAction({ action: "query_database", database: SOURCE }, {
        [`GET /v1/data_sources/${SOURCE}`]: DATABASE_ROUTES[`GET /v1/data_sources/${SOURCE}`],
        [`POST /v1/data_sources/${SOURCE}/query`]: { body: { results: [], has_more: false } },
    })
    assert.deepEqual(direct.sent, [`GET /v1/databases/${SOURCE}`, `GET /v1/data_sources/${SOURCE}`, `POST /v1/data_sources/${SOURCE}/query`])
    assert.deepEqual(direct.result, { results: [], count: 0, first: null, hasMore: false })

    const two = { [`GET /v1/databases/${DATABASE}`]: { body: { data_sources: [{ id: "other", name: "Archive" }, { id: SOURCE, name: "Tasks" }] } }, [`GET /v1/data_sources/${SOURCE}`]: DATABASE_ROUTES[`GET /v1/data_sources/${SOURCE}`], [`POST /v1/data_sources/${SOURCE}/query`]: { body: { results: [] } } }
    await assert.rejects(runAction({ action: "query_database", database: DATABASE }, two), inputError(/2 data sources \(Archive, Tasks\)/))
    await assert.rejects(runAction({ action: "query_database", database: DATABASE, dataSource: "Nope" }, two), inputError(/no data source called "Nope"/))
    await runAction({ action: "query_database", database: DATABASE, dataSource: "tasks" }, two)

    // Neither a database nor a data source: the first answer, which says how to share it, is what is shown.
    await assert.rejects(runAction({ action: "query_database", database: DATABASE }, {}), failsAs("not_found", /Connections/))
})

test("query: filters, order, every property asked for, and pages of answers up to the limit", async () => {
    const { result, calls } = await runAction(
        {
            action: "query_database", database: DATABASE, limit: "{{want}}", match: "any", sortBy: "Due", sortDirection: "ascending",
            filters: [{ id: "a", property: "Status", operator: "equals", value: "{{state}}" }, { id: "b", property: "due", operator: "on_or_before", value: "today" }],
        },
        {
            ...DATABASE_ROUTES,
            [`POST /v1/data_sources/${SOURCE}/query`]: [
                { body: { results: [pageAnswer("One"), { object: "data_source", id: "x" }], has_more: true, next_cursor: "next" } },
                { body: { results: [pageAnswer("Two"), pageAnswer("Three")], has_more: false, next_cursor: null } },
            ],
        },
        { want: 3, state: "done" },
    )
    const [first, second] = calls.slice(2)
    assert.deepEqual(first.body, {
        filter: { or: [{ property: "Status", status: { equals: "Done" } }, { property: "Due", date: { on_or_before: "today" } }] },
        sorts: [{ property: "Due", direction: "ascending" }],
        page_size: 3,
    })
    assert.deepEqual(second.body, { ...first.body, page_size: 2, start_cursor: "next" })
    // The title first, and an ID as Notion sends it (percent-encoded) is not encoded twice.
    assert.deepEqual(first.query.slice(0, 2), [["filter_properties", "title"], ["filter_properties", "a=b"]])
    assert.equal(first.query.length, Object.keys(PROPERTIES).length)
    assert.deepEqual((result.results as { title: string }[]).map((page) => page.title), ["One", "Two", "Three"])
    assert.equal(result.count, 3)
    assert.equal(result.hasMore, false)
})

test("query: one filter goes as it is, and more than the limit is said", async () => {
    const { result, calls } = await runAction(
        { action: "query_database", database: DATABASE, limit: "1", filters: [{ id: "a", property: "Tags", operator: "contains", value: "web" }] },
        { ...DATABASE_ROUTES, [`POST /v1/data_sources/${SOURCE}/query`]: { body: { results: [pageAnswer()], has_more: true, next_cursor: "more" } } },
    )
    assert.deepEqual(calls[2].body, { filter: { property: "Tags", multi_select: { contains: "web" } }, page_size: 1 })
    assert.equal(calls.length, 3)
    assert.equal(result.hasMore, true)
})

test("get a page, with or without its text", async () => {
    const routes = { [`GET /v1/pages/${PAGE}`]: { body: pageAnswer() }, [`GET /v1/pages/${PAGE}/markdown`]: { body: { markdown: "Semi-skimmed", truncated: false } } }
    const full = await runAction({ action: "get_page", page: "{{found.first}}" }, routes, { found: { first: { id: PAGE, title: "Buy milk" } } })
    assert.equal(full.result.content, "Semi-skimmed")
    assert.equal(full.result.contentTruncated, false)
    assert.deepEqual(full.result.properties, { Name: "Buy milk", Status: "Done", Price: 3, Tags: [] })
    const bare = await runAction({ action: "get_page", page: PAGE_LINK, includeContent: false }, routes)
    assert.deepEqual(bare.sent, [`GET /v1/pages/${PAGE}`])
    assert.equal("content" in bare.result, false)
})

test("update: an empty box clears, an empty variable leaves alone", async () => {
    const routes = { [`GET /v1/pages/${PAGE}`]: { body: pageAnswer() }, [`PATCH /v1/pages/${PAGE}`]: { body: pageAnswer("Renamed") } }
    const { result, calls } = await runAction(
        { action: "update_page", page: PAGE, title: "Renamed", properties: [{ id: "1", name: "Status", value: "" }, { id: "2", name: "Price", value: "{{nothing}}" }, { id: "3", name: "Tags", value: "x, y" }] },
        routes,
    )
    assert.deepEqual(calls[1].body, {
        properties: { Status: { status: null }, Tags: { multi_select: [{ name: "x" }, { name: "y" }] }, Name: { title: [{ type: "text", text: { content: "Renamed" } }] } },
    })
    assert.equal(result.changed, true)
    assert.deepEqual(result.skipped, ["Price"])

    const nothing = await runAction({ action: "update_page", page: PAGE, title: "{{nothing}}", properties: [{ id: "2", name: "Price", value: "{{nothing}}" }] }, routes)
    assert.deepEqual(nothing.sent, [`GET /v1/pages/${PAGE}`])
    assert.equal(nothing.result.changed, false)
    assert.deepEqual(nothing.result.skipped, ["title", "Price"])

    const loose = { [`GET /v1/pages/${PAGE}`]: { body: { ...pageAnswer(), parent: { type: "page_id" }, properties: { title: { id: "title", type: "title", title: [] } } } } }
    await assert.rejects(runAction({ action: "update_page", page: PAGE, properties: [{ id: "1", name: "Status", value: "Done" }] }, loose), inputError(/isn't in a database, so only its title/))
})

test("add text to a page, at the end or the start", async () => {
    const { result, calls } = await runAction(
        { action: "append_text", page: PAGE, content: "- {{item}}", position: "start" },
        { [`PATCH /v1/pages/${PAGE}/markdown`]: { body: { id: PAGE, warnings: [{ code: "unsupported_tag" }] } } },
        { item: "milk & <eggs>" },
    )
    assert.deepEqual(calls[0].body, { markdown_version: "v2", type: "insert_content", insert_content: { content: "- milk & <eggs>", position: { type: "start" } } })
    assert.deepEqual(result, { id: PAGE, appended: true, warnings: ["unsupported_tag"] })
})

test("search pages and databases", async () => {
    const { result, calls } = await runAction(
        { action: "search", query: "{{word}}", searchFor: "database", searchSort: "recent", limit: "5" },
        {
            "POST /v1/search": {
                body: {
                    results: [{ object: "data_source", id: SOURCE, url: "https://www.notion.so/x", title: [{ plain_text: "Tasks" }], parent: { database_id: DATABASE } }, pageAnswer()],
                    has_more: true,
                },
            },
        },
        { word: "tas" },
    )
    assert.deepEqual(calls[0].body, { query: "tas", filter: { property: "object", value: "data_source" }, sort: { timestamp: "last_edited_time", direction: "descending" }, page_size: 5 })
    const [database, page] = result.results as Record<string, unknown>[]
    assert.equal(database.type, "database")
    assert.equal(database.title, "Tasks")
    assert.equal(database.databaseId, DATABASE)
    assert.equal(page.type, "page")
    assert.equal(page.title, "Buy milk")
    assert.equal(result.hasMore, true)
})

test("a variable with no value stops the step before anything is sent", () => {
    const plan = (changes: Partial<NotionData>, context: Record<string, unknown> = {}) => () => planNotion(settings(changes), context)
    assert.throws(plan({ action: "get_page", page: "{{gone}}" }), inputError(/page came out empty/))
    assert.throws(plan({ action: "get_page", page: "{{x}}" }, { x: "not a link" }), inputError(/not a page's link or ID/))
    assert.throws(plan({ database: DATABASE, title: "{{gone}}" }), inputError(/title came out empty/))
    assert.throws(plan({ action: "query_database", database: DATABASE, filters: [{ id: "a", property: "Status", operator: "equals", value: "{{gone}}" }] }), inputError(/filter on Status has no value/))
    assert.throws(plan({ action: "query_database", database: DATABASE, limit: "{{n}}" }, { n: "lots" }), inputError(/limit must be a number from 1 to 500/))
    assert.throws(plan({ action: "search", query: "{{gone}}" }), inputError(/search text came out empty/))
    assert.throws(plan({ action: "append_text", page: PAGE, content: "{{gone}}" }), inputError(/text to add came out empty/))
    assert.throws(plan({ action: "append_text", page: PAGE, content: "{{#if}}" }), inputError(/could not be read/))
})

/* ---------------------------------- the step ---------------------------------- */

test("what a failure becomes: stop, wait as told, or try again", () => {
    const from = (kind: NotionErrorKind, info: ConstructorParameters<typeof NotionError>[2] = {}) => toStepError(new NotionError("why", kind, info))
    for (const kind of ["auth", "forbidden", "block_limit", "not_found", "invalid", "too_large"] as const) assert.ok(from(kind) instanceof NonRetriableError, kind)
    assert.ok(from("rate_limited", { retryAfterMs: 90_000 }) instanceof RetryAfterError)
    assert.ok(from("busy") instanceof RetryAfterError)
    assert.ok(from("server", { maybeApplied: true }) instanceof NonRetriableError)
    assert.ok(from("network", { maybeApplied: true }) instanceof NonRetriableError)
    for (const kind of ["server", "network", "conflict"] as const) assert.ok(!(from(kind) instanceof NonRetriableError) && !(from(kind) instanceof RetryAfterError), kind)
    assert.match(from("auth").message, /^Notion: why/)
    assert.ok(toStepError(new NotionInputError("x")) instanceof NonRetriableError)
})

function stepParams(data: Partial<NotionData>, context: Record<string, unknown> = {}) {
    const ran: string[] = []
    const reports: unknown[] = []
    const params = {
        data, context, nodeId: "n1", workflowId: "w1",
        step: { run: async (name: string, work: () => unknown) => { ran.push(name); return work() } },
        report: (details: unknown) => reports.push(details),
    } as unknown as NodeExecutorParams<Partial<NotionData>>
    return { params, ran, reports }
}

test("the step adds its result under its name, and the token stays out of what is recorded", async () => {
    const token = newToken()
    const notion = fakeNotion({ "POST /v1/search": { body: { results: [] } } })
    const asked: string[][] = []
    const { params, ran, reports } = stepParams({ action: "search", credentialId: "cred", variableName: "found" }, { before: 1 })
    const context = await runNotionStep(params, {
        loadToken: async (...ids) => { asked.push(ids); return token },
        createClient: (given) => createNotionClient(given, { fetch: notion.fetcher }),
    })
    assert.deepEqual(context, { before: 1, found: { results: [], count: 0, first: null, hasMore: false } })
    assert.deepEqual(asked, [["w1", "cred"]])
    assert.deepEqual(ran, ["notion-n1"])
    assert.ok(!JSON.stringify([context, reports]).includes(token))
})

test("a step that can't work never asks for the token", async () => {
    const deps = { loadToken: async () => assert.fail("asked for the token"), createClient: () => assert.fail("reached for Notion") }
    for (const data of [{ action: "search" as const }, { action: "get_page" as const, credentialId: "cred", page: "{{gone}}" }]) {
        const { params, ran } = stepParams(data)
        await assert.rejects(runNotionStep(params, deps), (error: unknown) => error instanceof NonRetriableError && error.message.startsWith("Notion: "))
        assert.deepEqual(ran, [])
    }
})
