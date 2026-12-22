import assert from "node:assert/strict"
import { test } from "node:test"
import {
  NotionError,
  type NotionClient,
  type NotionRequest,
} from "@/features/executions/components/notion/client"
import { buildRoadmap } from "./lib/roadmap"
import { applyStatus } from "./lib/schedule"
import { applySync } from "./lib/sync"
import {
  createLearningDatabase,
  pushTopic,
  syncPlan,
  type SyncResult,
} from "./server/notion-sync"
import type { LearningPlan, Lesson } from "./types"

const NOW = "2026-12-22T10:00:00.000Z"
const TODAY = "2026-12-22"

/* A Notion that keeps one database in memory, and behaves like the real one where the sync depends on it. */

type Value = Record<string, unknown>
type Column = {
  id: string
  type: string
  status?: { options: { name: string }[] }
  select?: unknown
}
type Row = {
  id: string
  properties: Record<string, Value>
  last_edited_time: string
  in_trash: boolean
  markdown: string[]
}

/** What was sent for a property, the way Notion sends it back. */
const answered = (properties: Record<string, Value>) =>
  Object.fromEntries(
    Object.entries(properties).map(([name, value]) => {
      const pieces = (value.title ?? value.rich_text) as
        | { text: { content: string } }[]
        | undefined
      if (!pieces) return [name, value]
      const key = value.title ? "title" : "rich_text"
      return [
        name,
        {
          [key]: pieces.map((piece) => ({
            ...piece,
            plain_text: piece.text.content,
          })),
        },
      ]
    })
  )

type Fake = {
  schema: Record<string, Column>
  rows: Row[]
  calls: NotionRequest[]
  at: (moment: string) => void
  writes: () => number
  row: (title: string) => Row
  text: (row: Row, column: string) => string
  option: (row: Row, column: string) => string
  edit: (row: Row, properties: Record<string, Value>) => void
  add: (properties: Record<string, Value>, markdown?: string) => Row
  notion: NotionClient
}

function fakeNotion({ refuseStatus = false } = {}) {
  let time = Date.parse("2026-12-22T09:00:00.000Z")
  // Notion rounds an edit's time down to the minute.
  const stamp = () => new Date(Math.floor(time / 60_000) * 60_000).toISOString()
  const fake: Fake = {
    schema: {},
    rows: [],
    calls: [],
    at: (moment: string) => (time = Date.parse(moment)),
    writes: () => fake.calls.filter((call) => call.write).length,
    row: (title: string) =>
      fake.rows.find((row) => fake.text(row, "Topic") === title)!,
    text: (row: Row, column: string) => {
      const value = row.properties[column]
      const pieces = (value?.title ?? value?.rich_text ?? []) as {
        plain_text: string
      }[]
      return pieces.map((piece) => piece.plain_text).join("")
    },
    option: (row: Row, column: string) => {
      const value = row.properties[column] as
        | { status?: { name: string }; select?: { name: string } }
        | undefined
      return value?.status?.name ?? value?.select?.name ?? ""
    },
    /** Somebody changing a row in Notion. */
    edit: (row: Row, properties: Record<string, Value>) => {
      Object.assign(row.properties, answered(properties))
      row.last_edited_time = stamp()
    },
    add: (properties: Record<string, Value>, markdown = "") => {
      const row: Row = {
        id: `page${fake.rows.length + 1}`,
        properties: answered(properties),
        last_edited_time: stamp(),
        in_trash: false,
        markdown: markdown ? [markdown] : [],
      }
      fake.rows.push(row)
      return row
    },
    notion: async (request) => {
      fake.calls.push(request)
      const body = (request.body ?? {}) as {
        properties: Record<string, Value>
        initial_data_source: { properties: Record<string, Value> }
        markdown?: string
        insert_content: { content: string }
        in_trash?: boolean
      }
      const status = (
        body.properties?.Status as { status?: { name: string } } | undefined
      )?.status?.name
      if (
        status &&
        !fake.schema.Status.status!.options.some(
          (option) => option.name === status
        )
      )
        throw new NotionError(`No status option called ${status}`, "invalid")
      if (request.path === "/v1/databases") {
        const { properties } = body.initial_data_source
        if (refuseStatus && properties.Status.status)
          throw new NotionError("Status can't be made", "invalid")
        fake.schema = Object.fromEntries(
          Object.entries(properties).map(([name, definition], index) => {
            const type = Object.keys(definition)[0]
            return [
              name,
              {
                ...definition,
                id: type === "title" ? "title" : `p%3A${index}`,
                type,
              } as Column,
            ]
          })
        )
        return {
          id: "db1",
          url: "https://www.notion.so/db1",
          data_sources: [{ id: "ds1" }],
        }
      }
      if (request.path === "/v1/data_sources/ds1")
        return { properties: fake.schema }
      if (request.path === "/v1/data_sources/ds1/query")
        return {
          results: fake.rows.map((row) => ({
            object: "page",
            ...structuredClone(row),
          })),
          has_more: false,
        }
      if (request.path === "/v1/pages")
        return { id: fake.add(body.properties, body.markdown).id }
      const [, pageId, markdown] = /^\/v1\/pages\/([^/]+)(\/markdown)?$/.exec(
        request.path
      )!
      const row = fake.rows.find((item) => item.id === pageId)!
      if (markdown) row.markdown.push(body.insert_content.content)
      else if (body.in_trash) row.in_trash = true
      else fake.edit(row, body.properties)
      return { id: pageId }
    },
  }
  return fake
}

function samplePlan(): LearningPlan {
  const topic = (key: string, title: string) => ({
    key,
    title,
    summary: `About ${title}`,
    minutes: 60,
    difficulty: 2,
    needs: [],
  })
  const roadmap = buildRoadmap(
    {
      title: "Rust",
      summary: "Learn Rust",
      modules: [
        {
          title: "Basics, first",
          summary: "",
          project: "",
          topics: [
            topic("a", "Syntax"),
            topic("b", "Types"),
            topic("c", "Traits"),
          ],
        },
        {
          title: "Async",
          summary: "",
          project: "",
          topics: [topic("d", "Futures")],
        },
      ],
    },
    NOW
  )
  return {
    id: "plan1",
    subject: "rust",
    goal: "",
    known: "",
    level: "beginner",
    depth: "standard",
    targets: { weeklyHours: 7, date: null },
    schedule: { m1: "2026-12-30", m2: "2027-01-02" },
    startedOn: TODAY,
    ai: { provider: "groq", model: "openai/gpt-oss-120b", credentialId: null },
    notion: null,
    createdAt: NOW,
    updatedAt: NOW,
    version: 1,
    ...roadmap,
  }
}

const apply = (plan: LearningPlan, result: SyncResult) =>
  applySync(plan, result, TODAY, NOW).plan
const topicOf = (plan: LearningPlan, title: string) =>
  plan.topics.find((topic) => topic.title === title)!
const change = (
  plan: LearningPlan,
  title: string,
  fields: Partial<LearningPlan["topics"][number]>
): LearningPlan => ({
  ...plan,
  topics: plan.topics.map((topic) =>
    topic.title === title ? { ...topic, ...fields } : topic
  ),
})

const sync = (
  fake: ReturnType<typeof fakeNotion>,
  plan: LearningPlan,
  limit = 20,
  lessons = new Map<string, Lesson>()
) => syncPlan(fake.notion, plan, lessons, { limit })

/** A plan whose database is made and filled. */
async function connected() {
  const fake = fakeNotion()
  const database = await createLearningDatabase(
    fake.notion,
    samplePlan(),
    "parent"
  )
  let plan: LearningPlan = {
    ...samplePlan(),
    notion: {
      credentialId: "c1",
      ...database,
      autoSync: true,
      lastSyncedAt: null,
    },
  }
  plan = apply(plan, await sync(fake, plan))
  return { fake, plan }
}

test("the database has a status column, or a select where one is refused", async () => {
  const made = await createLearningDatabase(
    fakeNotion().notion,
    samplePlan(),
    "parent"
  )
  assert.equal(made.statusType, "status")
  assert.equal(made.dataSourceId, "ds1")
  const fallback = await createLearningDatabase(
    fakeNotion({ refuseStatus: true }).notion,
    samplePlan(),
    "parent"
  )
  assert.equal(fallback.statusType, "select")
})

test("rows are written in batches, and a sync with nothing new writes nothing", async () => {
  const fake = fakeNotion()
  const database = await createLearningDatabase(
    fake.notion,
    samplePlan(),
    "parent"
  )
  let plan: LearningPlan = {
    ...samplePlan(),
    notion: {
      credentialId: "c1",
      ...database,
      autoSync: true,
      lastSyncedAt: null,
    },
  }

  const first = await sync(fake, plan, 3)
  assert.deepEqual([first.created, first.remaining], [3, 1])
  plan = apply(plan, first)
  const second = await sync(fake, plan, 3)
  assert.deepEqual([second.created, second.remaining], [1, 0])
  plan = apply(plan, second)

  const row = fake.row("Types")
  assert.equal(fake.option(row, "Status"), "To learn")
  assert.equal(fake.option(row, "Module"), "1. Basics · first")
  assert.equal(fake.text(row, "Topic ID"), topicOf(plan, "Types").id)

  const writes = fake.writes()
  const third = await sync(fake, plan)
  assert.deepEqual(
    [
      third.created,
      third.pushed,
      third.pulled,
      third.patches.length,
      third.remaining,
    ],
    [0, 0, 0, 0, 0]
  )
  assert.equal(fake.writes(), writes)
  // The other columns are asked for by their ids, decoded.
  const query = fake.calls.findLast((call) => call.path.endsWith("/query"))!
  assert.ok(
    query.query!.some(
      ([name, value]) => name === "filter_properties" && value === "p:1"
    )
  )
})

test("a change on either side reaches the other, and the later of two wins", async () => {
  const { fake, plan: start } = await connected()
  let plan = start

  fake.at("2026-12-22T11:00:00.000Z")
  fake.edit(fake.row("Syntax"), { Status: { status: { name: "Done" } } })
  const pulled = await sync(fake, plan)
  assert.equal(pulled.pulled, 1)
  plan = apply(plan, pulled)
  assert.equal(topicOf(plan, "Syntax").status, "done")
  assert.equal(topicOf(plan, "Syntax").review!.due, "2026-12-23")

  // Finishing it scheduled a review, which goes back to Notion.
  plan = apply(plan, await sync(fake, plan))
  assert.deepEqual(fake.row("Syntax").properties["Next review"], {
    date: { start: "2026-12-23" },
  })

  plan = change(plan, "Types", {
    notes: "my notes",
    updatedAt: "2026-12-22T12:00:00.000Z",
  })
  plan = apply(plan, await sync(fake, plan))
  assert.equal(fake.text(fake.row("Types"), "Notes"), "my notes")

  // Both changed: the app's edit (12:30) is older than Notion's (13:00), then newer.
  fake.at("2026-12-22T13:00:00.000Z")
  fake.edit(fake.row("Traits"), { Status: { status: { name: "Done" } } })
  plan = change(plan, "Traits", {
    status: "learning",
    updatedAt: "2026-12-22T12:30:00.000Z",
  })
  plan = apply(plan, await sync(fake, plan))
  assert.equal(topicOf(plan, "Traits").status, "done")

  fake.edit(fake.row("Futures"), { Status: { status: { name: "Done" } } })
  plan = change(plan, "Futures", {
    status: "learning",
    updatedAt: "2026-12-22T14:00:00.000Z",
  })
  plan = apply(plan, await sync(fake, plan))
  assert.equal(topicOf(plan, "Futures").status, "learning")
  assert.equal(fake.option(fake.row("Futures"), "Status"), "Learning")
})

test("a row added in Notion becomes a topic of the module it names", async () => {
  const { fake, plan: start } = await connected()
  let plan = start
  fake.add({
    Topic: { title: [{ text: { content: "Tokio" } }] },
    Module: { select: { name: "1. Basics · first" } },
  })

  const found = await sync(fake, plan)
  assert.equal(found.imports.length, 1)
  plan = apply(plan, found)
  assert.equal(topicOf(plan, "Tokio").moduleId, "m1")

  plan = apply(plan, await sync(fake, plan))
  assert.equal(
    fake.text(fake.row("Tokio"), "Topic ID"),
    topicOf(plan, "Tokio").id
  )
  assert.equal((await sync(fake, plan)).imports.length, 0)
  assert.equal(plan.topics.length, 5)
})

test("a renamed column or a made-up status is left alone, never read as emptied", async () => {
  const { fake, plan: start } = await connected()
  let plan = start
  plan = change(plan, "Syntax", {
    notes: "keep me",
    updatedAt: "2026-12-22T12:00:00.000Z",
  })
  plan = apply(plan, await sync(fake, plan))

  const { Notes, ...others } = fake.schema
  fake.schema = { ...others, "My notes": Notes }
  fake.at("2026-12-22T15:00:00.000Z")
  fake.edit(fake.row("Syntax"), { Minutes: { number: 1 } })
  const renamed = await sync(fake, plan)
  assert.match(renamed.warnings.join(" "), /Notes/)
  plan = apply(plan, renamed)
  assert.equal(topicOf(plan, "Syntax").notes, "keep me")

  fake.schema.Status.status!.options.push({ name: "Blocked" })
  fake.edit(fake.row("Types"), { Status: { status: { name: "Blocked" } } })
  plan = apply(plan, await sync(fake, plan))
  assert.equal(fake.option(fake.row("Types"), "Status"), "Blocked")
  assert.equal(topicOf(plan, "Types").status, "todo")

  // Changing it in the app does write over it.
  plan = change(plan, "Types", {
    status: "learning",
    updatedAt: "2026-12-22T16:00:00.000Z",
  })
  plan = apply(plan, await sync(fake, plan))
  assert.equal(fake.option(fake.row("Types"), "Status"), "Learning")
})

test("a status column without an option is not failed on, nor the app's status undone", async () => {
  const { fake, plan: start } = await connected()
  let plan = start
  fake.schema.Status.status!.options = [
    { name: "To learn" },
    { name: "Learning" },
  ]
  plan = change(plan, "Syntax", {
    ...applyStatus(
      topicOf(plan, "Syntax"),
      "done",
      TODAY,
      "2026-12-22T12:00:00.000Z"
    ),
  })

  for (let round = 0; round < 2; round++) {
    const result = await sync(fake, plan)
    assert.match(result.warnings.join(" "), /"Done"/)
    plan = apply(plan, result)
    assert.equal(topicOf(plan, "Syntax").status, "done")
  }
  assert.equal(fake.option(fake.row("Syntax"), "Status"), "To learn")
})

test("an automatic push writes only what changed", async () => {
  const { fake, plan: start } = await connected()
  let plan = start
  plan = change(plan, "Syntax", {
    ...applyStatus(topicOf(plan, "Syntax"), "done", TODAY, NOW),
    notes: "not sent",
  })
  const link = await pushTopic(
    fake.notion,
    plan.notion!,
    topicOf(plan, "Syntax"),
    ["status", "review"]
  )
  assert.equal(link.base.status, "done")
  assert.equal(link.base.notes, "")
  assert.equal(fake.option(fake.row("Syntax"), "Status"), "Done")
  assert.equal(fake.text(fake.row("Syntax"), "Notes"), "")
})

test("a lesson is written into its topic's page once", async () => {
  const { fake, plan: start } = await connected()
  let plan = start
  const lesson: Lesson = {
    overview: "Overview",
    keyPoints: ["One"],
    example: "",
    practice: ["Try it"],
    pitfalls: [],
    searches: [],
    model: "m",
    createdAt: NOW,
  }
  const lessons = new Map([[topicOf(plan, "Syntax").id, lesson]])
  plan = apply(plan, await sync(fake, plan, 20, lessons))
  plan = apply(plan, await sync(fake, plan, 20, lessons))
  assert.equal(
    fake
      .row("Syntax")
      .markdown.join("\n")
      .match(/## Lesson/g)!.length,
    1
  )
  assert.equal(topicOf(plan, "Syntax").notion!.lessonSent, true)
})
