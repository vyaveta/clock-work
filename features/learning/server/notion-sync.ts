import "server-only"
import {
  NotionError,
  type NotionClient,
} from "@/features/executions/components/notion/client"
import {
  readSchema,
  richText,
  type SchemaProperty,
} from "@/features/executions/components/notion/properties"
import {
  COLUMNS,
  DIFFICULTY,
  NOTION_STATUS,
  merge,
  moduleOption,
  statusFromNotion,
} from "../lib/notion-map"
import { ROADMAP_LIMITS, orderedTopics } from "../lib/roadmap"
import type { SyncImport, SyncPatch } from "../lib/sync"
import type {
  LearningPlan,
  Lesson,
  NotionBase,
  NotionConnection,
  NotionLink,
  Topic,
  TopicStatus,
} from "../types"

/**
 * A learning plan as a Notion database, one row per topic, kept in step both ways. This file only talks to Notion
 * (through the client it is given); saving what it finds is notion.ts's job. See documentation/LEARNING_CAMPAIGN.md.
 */

type Json = Record<string, unknown>
const asObject = (value: unknown): Json =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Json)
    : {}
const asList = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : []
const asText = (value: unknown) => (typeof value === "string" ? value : "")

const EXPECTED: Record<keyof typeof COLUMNS, string[]> = {
  title: ["title"],
  status: ["status", "select"],
  module: ["select"],
  order: ["number"],
  minutes: ["number"],
  studied: ["number"],
  difficulty: ["select"],
  review: ["date"],
  due: ["date"],
  notes: ["rich_text"],
  id: ["rich_text"],
}

type Column = keyof typeof COLUMNS
type Source = { columns: Map<Column, SchemaProperty> }

/** What a row should hold. */
type Values = {
  title: string
  status: TopicStatus
  module: string
  order: number
  minutes: number
  studied: number
  difficulty: number
  review: string | null
  due: string | null
  notes: string
  id: string
}

const COLORS = [
  "gray",
  "brown",
  "orange",
  "yellow",
  "green",
  "blue",
  "purple",
  "pink",
  "red",
  "default",
]

function databaseProperties(
  plan: LearningPlan,
  statusType: NotionConnection["statusType"]
) {
  const statusOptions = [
    { name: NOTION_STATUS.todo, color: "default", group: "To-do" },
    { name: NOTION_STATUS.learning, color: "yellow", group: "In progress" },
    { name: NOTION_STATUS.done, color: "green", group: "Complete" },
  ]
  const modules = plan.modules.map((module, index) => ({
    name: moduleOption(plan, module.id),
    color: COLORS[index % COLORS.length],
  }))
  const number = { number: { format: "number" } }
  return {
    [COLUMNS.title]: { title: {} },
    [COLUMNS.status]:
      statusType === "status"
        ? { status: { options: statusOptions } }
        : {
            select: {
              options: statusOptions.map(({ name, color }) => ({
                name,
                color,
              })),
            },
          },
    [COLUMNS.module]: { select: { options: modules } },
    [COLUMNS.order]: number,
    [COLUMNS.minutes]: number,
    [COLUMNS.studied]: number,
    [COLUMNS.difficulty]: {
      select: { options: DIFFICULTY.map((name) => ({ name })) },
    },
    [COLUMNS.review]: { date: {} },
    [COLUMNS.due]: { date: {} },
    [COLUMNS.notes]: { rich_text: {} },
    [COLUMNS.id]: { rich_text: {} },
  }
}

export async function createLearningDatabase(
  notion: NotionClient,
  plan: LearningPlan,
  parentPageId: string
) {
  const create = (statusType: NotionConnection["statusType"]) =>
    notion({
      method: "POST",
      path: "/v1/databases",
      write: true,
      about: "page",
      body: {
        parent: { type: "page_id", page_id: parentPageId },
        title: richText(`Learning: ${plan.title}`),
        ...(plan.summary ? { description: richText(plan.summary) } : {}),
        icon: { type: "emoji", emoji: "🎓" },
        initial_data_source: {
          properties: databaseProperties(plan, statusType),
        },
      },
    })

  let statusType: NotionConnection["statusType"] = "status"
  let database: Json
  try {
    database = await create(statusType)
  } catch (error) {
    // Where a status column can't be made, a select holds the same three values.
    if (!(error instanceof NotionError) || error.kind !== "invalid") throw error
    statusType = "select"
    database = await create(statusType)
  }

  const databaseId = asText(database.id)
  if (!asList(database.data_sources).length)
    database = await notion({
      method: "GET",
      path: `/v1/databases/${databaseId}`,
      about: "database",
    })
  const dataSourceId = asText(asObject(asList(database.data_sources)[0]).id)
  if (!databaseId || !dataSourceId)
    throw new NotionError(
      "Notion made the database but did not say where it is. Look for it in Notion, then try again.",
      "server"
    )
  return {
    databaseId,
    dataSourceId,
    url:
      asText(database.url) ||
      `https://www.notion.so/${databaseId.replaceAll("-", "")}`,
    statusType,
  }
}

/** Which of our columns the database still has, of the right kind. */
async function readSource(
  notion: NotionClient,
  dataSourceId: string
): Promise<Source> {
  const source = await notion({
    method: "GET",
    path: `/v1/data_sources/${encodeURIComponent(dataSourceId)}`,
    about: "database",
  })
  if (source.in_trash === true)
    throw new NotionError(
      "The Notion database is in the trash. Restore it there, or disconnect and connect again.",
      "not_found"
    )
  const schema = readSchema(source.properties)
  const columns = new Map<Column, SchemaProperty>()
  for (const key of Object.keys(COLUMNS) as Column[]) {
    // A database has exactly one title column, whatever it was renamed to.
    const found =
      key === "title"
        ? schema.find((property) => property.type === "title")
        : schema.find((property) => property.name === COLUMNS[key])
    if (found && EXPECTED[key].includes(found.type)) columns.set(key, found)
  }
  return { columns }
}

/** The database's own word for a status, or null where a status column has none (Notion won't add one). */
function statusOption(property: SchemaProperty, status: TopicStatus) {
  const own = property.options?.find(
    (option) => statusFromNotion(option) === status
  )
  if (own) return own
  return property.type === "status" ? null : NOTION_STATUS[status]
}

const canWriteStatus = (source: Source, status: TopicStatus) => {
  const property = source.columns.get("status")
  return property !== undefined && statusOption(property, status) !== null
}

/** Notion's property IDs arrive percent-encoded, and the query string encodes them again. */
const decodeId = (id: string) => {
  try {
    return decodeURIComponent(id)
  } catch {
    return id
  }
}

type Row = Omit<
  Values,
  "status" | "difficulty" | "order" | "minutes" | "studied"
> & {
  pageId: string
  lastEdited: string
  status: TopicStatus | null
  /** The status as Notion words it, which may be one the person made up. */
  statusName: string
  order: number | null
  minutes: number | null
  studied: number | null
}

function readRow(page: Json, source: Source): Row {
  const properties = asObject(page.properties)
  const cell = (column: Column) =>
    asObject(properties[source.columns.get(column)?.name ?? ""])
  const text = (column: Column) =>
    asList(cell(column).title ?? cell(column).rich_text)
      .map(
        (piece) =>
          asText(asObject(piece).plain_text) ||
          asText(asObject(asObject(piece).text).content)
      )
      .join("")
  const option = (column: Column) =>
    asText(asObject(cell(column).status).name) ||
    asText(asObject(cell(column).select).name)
  const number = (column: Column) => {
    const value = cell(column).number
    return typeof value === "number" ? value : null
  }
  const day = (column: Column) =>
    asText(asObject(cell(column).date).start).slice(0, 10) || null
  return {
    pageId: asText(page.id),
    lastEdited: asText(page.last_edited_time),
    title: text("title"),
    status: statusFromNotion(option("status")),
    statusName: option("status"),
    module: option("module"),
    order: number("order"),
    minutes: number("minutes"),
    studied: number("studied"),
    review: day("review"),
    due: day("due"),
    notes: text("notes").slice(0, ROADMAP_LIMITS.notes),
    id: text("id").trim(),
  }
}

async function readRows(
  notion: NotionClient,
  dataSourceId: string,
  source: Source
) {
  // A row comes back with only its title unless its other columns are asked for.
  const wanted = [...source.columns.values()].map(
    (property): [string, string] => ["filter_properties", decodeId(property.id)]
  )
  const rows: Row[] = []
  let cursor = ""
  for (let request = 0; request < 10; request++) {
    const answer = await notion({
      method: "POST",
      path: `/v1/data_sources/${encodeURIComponent(dataSourceId)}/query`,
      query: wanted,
      about: "database",
      body: { page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) },
    })
    rows.push(
      ...asList(answer.results)
        .map(asObject)
        .filter((page) => page.object === "page" && page.in_trash !== true)
        .map((page) => readRow(page, source))
    )
    cursor = answer.has_more === true ? asText(answer.next_cursor) : ""
    if (!cursor) break
  }
  return rows
}

/** The values as Notion takes them, for the columns the database still has. */
function toProperties(values: Partial<Values>, source: Source): Json {
  const out: Json = {}
  const put = (
    column: Column,
    value: (property: SchemaProperty) => unknown
  ) => {
    const property = source.columns.get(column)
    const made = property ? value(property) : null
    if (property && made !== null) out[property.name] = made
  }
  if (values.title !== undefined)
    put("title", () => ({ title: richText(values.title!) }))
  if (values.status !== undefined)
    put("status", (property) => {
      const name = statusOption(property, values.status!)
      if (name === null) return null
      return property.type === "status"
        ? { status: { name } }
        : { select: { name } }
    })
  if (values.module !== undefined)
    put("module", () => ({ select: { name: values.module } }))
  if (values.order !== undefined) put("order", () => ({ number: values.order }))
  if (values.minutes !== undefined)
    put("minutes", () => ({ number: values.minutes }))
  if (values.studied !== undefined)
    put("studied", () => ({ number: values.studied }))
  if (values.difficulty !== undefined)
    put("difficulty", () => ({
      select: { name: DIFFICULTY[values.difficulty! - 1] ?? DIFFICULTY[1] },
    }))
  if (values.review !== undefined)
    put("review", () => ({
      date: values.review ? { start: values.review } : null,
    }))
  if (values.due !== undefined)
    put("due", () => ({ date: values.due ? { start: values.due } : null }))
  if (values.notes !== undefined)
    put("notes", () => ({ rich_text: richText(values.notes!, "The notes") }))
  if (values.id !== undefined)
    put("id", () => ({ rich_text: richText(values.id!) }))
  return out
}

const baseOf = (values: Pick<Values, keyof NotionBase>): NotionBase => ({
  status: values.status,
  notes: values.notes,
  studied: values.studied,
  review: values.review,
  due: values.due,
})

const valuesOf = (plan: LearningPlan, topic: Topic, order: number): Values => ({
  title: topic.title,
  status: topic.status,
  module: moduleOption(plan, topic.moduleId),
  order,
  minutes: topic.minutes,
  studied: topic.studied,
  difficulty: topic.difficulty,
  review: topic.review?.due ?? null,
  due: plan.schedule[topic.moduleId] ?? null,
  notes: topic.notes,
  id: topic.id,
})

/** The columns where the row differs from what it should hold. The title and module are left as Notion has them. */
function differences(
  row: Row,
  wanted: Values,
  source: Source
): Partial<Values> {
  const changes: Partial<Values> = {}
  const has = (column: Column) => source.columns.has(column)
  if (has("status") && row.status !== wanted.status)
    changes.status = wanted.status
  if (has("notes") && row.notes !== wanted.notes) changes.notes = wanted.notes
  if (has("studied") && (row.studied ?? 0) !== wanted.studied)
    changes.studied = wanted.studied
  if (has("minutes") && row.minutes !== wanted.minutes)
    changes.minutes = wanted.minutes
  if (has("order") && row.order !== wanted.order) changes.order = wanted.order
  if (has("review") && row.review !== wanted.review)
    changes.review = wanted.review
  if (has("due") && row.due !== wanted.due) changes.due = wanted.due
  if (has("id") && row.id !== wanted.id) changes.id = wanted.id
  return changes
}

const bullets = (items: string[], mark = "-") =>
  items.map((item) => `${mark} ${item}`).join("\n")

export function lessonMarkdown(lesson: Lesson) {
  return [
    "## Lesson",
    lesson.overview,
    lesson.keyPoints.length
      ? `## Key points\n\n${bullets(lesson.keyPoints)}`
      : "",
    lesson.example ? `## Example\n\n${lesson.example}` : "",
    lesson.practice.length
      ? `## Practice\n\n${bullets(lesson.practice, "- [ ]")}`
      : "",
    lesson.pitfalls.length
      ? `## Watch out for\n\n${bullets(lesson.pitfalls)}`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n")
}

const updateRow = (notion: NotionClient, pageId: string, properties: Json) =>
  notion({
    method: "PATCH",
    path: `/v1/pages/${pageId}`,
    write: true,
    about: "page",
    body: { properties },
  })

export const trashRow = (notion: NotionClient, pageId: string) =>
  notion({
    method: "PATCH",
    path: `/v1/pages/${pageId}`,
    write: true,
    about: "page",
    body: { in_trash: true },
  })

export type SyncResult = {
  patches: SyncPatch[]
  imports: SyncImport[]
  created: number
  pushed: number
  pulled: number
  /** Rows still to be written, for another round. */
  remaining: number
  warnings: string[]
}

/**
 * One round of syncing. Each topic's status and notes are merged three ways (what both agreed on last, the app now,
 * Notion now); everything else is the app's to write. At most `limit` rows are written, so a round fits in a request.
 */
export async function syncPlan(
  notion: NotionClient,
  plan: LearningPlan,
  lessons: Map<string, Lesson>,
  { limit }: { limit: number }
): Promise<SyncResult> {
  const connection = plan.notion!
  const source = await readSource(notion, connection.dataSourceId)
  const rows = await readRows(notion, connection.dataSourceId, source)
  const byPage = new Map(rows.map((row) => [row.pageId, row]))
  const byTopic = new Map(
    rows.filter((row) => row.id).map((row) => [row.id, row])
  )

  const result: SyncResult = {
    patches: [],
    imports: [],
    created: 0,
    pushed: 0,
    pulled: 0,
    remaining: 0,
    warnings: [],
  }
  if (!source.columns.has("status"))
    result.warnings.push(
      `The "${COLUMNS.status}" column is missing or changed, so progress isn't synced.`
    )
  else {
    const missing = (Object.keys(NOTION_STATUS) as TopicStatus[]).filter(
      (status) => !canWriteStatus(source, status)
    )
    if (missing.length)
      result.warnings.push(
        `The "${COLUMNS.status}" column has no option for ${missing.map((status) => `"${NOTION_STATUS[status]}"`).join(" or ")}, so that isn't set in Notion.`
      )
  }
  if (!source.columns.has("notes"))
    result.warnings.push(
      `The "${COLUMNS.notes}" column is missing or changed, so notes aren't synced.`
    )
  if (!source.columns.has("id"))
    result.warnings.push(
      `The "${COLUMNS.id}" column is missing, so rows added in Notion can't be brought in.`
    )

  let budget = limit
  const used = new Set<string>()
  for (const [index, topic] of orderedTopics(plan).entries()) {
    const wanted = valuesOf(plan, topic, index + 1)
    const seen = { status: topic.status, notes: topic.notes }
    const lesson = lessons.get(topic.id)
    const row =
      (topic.notion && byPage.get(topic.notion.pageId)) || byTopic.get(topic.id)

    if (!row || used.has(row.pageId)) {
      // Not in Notion yet, or removed there.
      if (budget <= 0) {
        result.remaining++
        continue
      }
      budget--
      const content = [topic.summary, lesson ? lessonMarkdown(lesson) : ""]
        .filter(Boolean)
        .join("\n\n")
      const page = await notion({
        method: "POST",
        path: "/v1/pages",
        write: true,
        about: "database",
        body: {
          parent: {
            type: "data_source_id",
            data_source_id: connection.dataSourceId,
          },
          properties: toProperties(wanted, source),
          ...(content ? { markdown: content, markdown_version: "v2" } : {}),
        },
      })
      result.created++
      result.patches.push({
        topicId: topic.id,
        seen,
        link: {
          pageId: asText(page.id),
          base: baseOf(wanted),
          lessonSent: Boolean(lesson),
        },
      })
      continue
    }
    used.add(row.pageId)

    // A row found by its topic id alone has no shared starting point: what it holds is taken as that, so the app's wins.
    const base: NotionBase =
      topic.notion?.base ??
      baseOf({
        ...wanted,
        status: row.status ?? wanted.status,
        notes: row.notes,
      })
    // Notion rounds edit times to the minute; a tie goes to the app.
    const remoteNewer = row.lastEdited > topic.updatedAt
    // A column that is gone or was changed says nothing: it must not look like an emptied value.
    const remoteStatus = source.columns.has("status")
      ? (row.status ?? base.status)
      : base.status
    const remoteNotes = source.columns.has("notes") ? row.notes : base.notes
    const status = merge(base.status, topic.status, remoteStatus, remoteNewer)
    const notes = merge(base.notes, topic.notes, remoteNotes, remoteNewer)
    const target: Values = {
      ...wanted,
      status: status.value,
      notes: notes.value,
    }

    const changes = differences(row, target, source)
    // A status the person made up in Notion ("Blocked") is left alone until the topic's status changes here.
    if (row.status === null && row.statusName && status.from === "same")
      delete changes.status
    if (changes.status && !canWriteStatus(source, changes.status))
      delete changes.status
    // What both sides hold after this round. A value that could not be written stays as Notion has it.
    const agreed: NotionBase = {
      ...baseOf(target),
      status:
        changes.status !== undefined || remoteStatus === status.value
          ? status.value
          : remoteStatus,
      notes:
        changes.notes !== undefined || remoteNotes === notes.value
          ? notes.value
          : remoteNotes,
    }

    let lessonSent = topic.notion?.lessonSent ?? false
    const sendLesson = lesson && !lessonSent
    let written = true
    if (Object.keys(changes).length || sendLesson) {
      if (budget <= 0) {
        written = false
        result.remaining++
      } else {
        budget--
        if (Object.keys(changes).length)
          await updateRow(notion, row.pageId, toProperties(changes, source))
        if (sendLesson) {
          await notion({
            method: "PATCH",
            path: `/v1/pages/${row.pageId}/markdown`,
            write: true,
            about: "page",
            body: {
              markdown_version: "v2",
              type: "insert_content",
              insert_content: {
                content: lessonMarkdown(lesson),
                position: { type: "end" },
              },
            },
          })
          lessonSent = true
        }
        result.pushed++
      }
    }

    const link: NotionLink = {
      pageId: row.pageId,
      base: written ? agreed : base,
      lessonSent,
    }
    const patch: SyncPatch = { topicId: topic.id, seen, link }
    if (status.from === "remote") patch.status = status.value
    if (notes.from === "remote") patch.notes = notes.value
    const pulled = patch.status !== undefined || patch.notes !== undefined
    if (pulled) result.pulled++
    if (pulled || JSON.stringify(link) !== JSON.stringify(topic.notion))
      result.patches.push(patch)
  }

  // Rows added by hand in Notion: they have no topic id yet. A removed topic's row keeps its id and stays out.
  if (source.columns.has("id"))
    result.imports = rows
      .filter((row) => !used.has(row.pageId) && !row.id && row.title.trim())
      .slice(0, 50)
      .map((row) => ({
        pageId: row.pageId,
        module: row.module,
        title: row.title,
        status: row.status ?? "todo",
        notes: row.notes,
      }))
  return result
}

export type PushField = "status" | "notes" | "studied" | "review"

/** Writes just what changed in the app into one row. Returns the link with what was written agreed on. */
export async function pushTopic(
  notion: NotionClient,
  connection: NotionConnection,
  topic: Topic,
  fields: PushField[]
): Promise<NotionLink> {
  const link = topic.notion!
  const current: Pick<Values, PushField> = {
    status: topic.status,
    notes: topic.notes,
    studied: topic.studied,
    review: topic.review?.due ?? null,
  }
  const source = await readSource(notion, connection.dataSourceId)
  const changes: Partial<Values> = {}
  const base: NotionBase = { ...link.base }
  for (const field of fields) {
    // What can't be written is not agreed on, so the next sync still knows the app changed it.
    if (
      !source.columns.has(field) ||
      (field === "status" && !canWriteStatus(source, current.status))
    )
      continue
    Object.assign(changes, { [field]: current[field] })
    Object.assign(base, { [field]: current[field] })
  }
  if (!Object.keys(changes).length) return link
  await updateRow(notion, link.pageId, toProperties(changes, source))
  return { ...link, base }
}
