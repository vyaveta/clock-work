import type { LearningPlan, NotionLink, Topic, TopicStatus } from "../types"
import { moduleOption } from "./notion-map"
import { ROADMAP_LIMITS, clean, newTopic, nextId } from "./roadmap"
import { applyStatus } from "./schedule"

/**
 * Putting what a Notion sync found into the plan. The sync talks to Notion for a while, so it hands back patches that
 * are applied to the plan as it is by then: a value changed in the app meanwhile is kept. Pure.
 */

export type SyncPatch = {
  topicId: string
  /** The values the sync started from. A pulled value is only taken while the topic still has them. */
  seen: { status: TopicStatus; notes: string }
  link: NotionLink
  status?: TopicStatus
  notes?: string
}

/** A row somebody added in Notion. */
export type SyncImport = {
  pageId: string
  module: string
  title: string
  status: TopicStatus
  notes: string
}

/** The module that rows without a known module go to. */
export const IMPORT_MODULE = "Added in Notion"

const bare = (name: string) =>
  name
    .replace(/^\d+\.\s*/, "")
    .trim()
    .toLowerCase()

export function applySync(
  plan: LearningPlan,
  result: { patches: SyncPatch[]; imports: SyncImport[] },
  today: string,
  now: string
): { plan: LearningPlan; completed: number; imported: number } {
  let completed = 0
  const patches = new Map(result.patches.map((patch) => [patch.topicId, patch]))
  const withStatus = (topic: Topic, status: TopicStatus) => {
    if (status === "done" && topic.status !== "done") completed++
    return applyStatus(topic, status, today, now)
  }

  const topics = plan.topics.map((topic) => {
    const patch = patches.get(topic.id)
    if (!patch) return topic
    let next: Topic = { ...topic, notion: patch.link }
    if (patch.status && topic.status === patch.seen.status)
      next = withStatus(next, patch.status)
    if (patch.notes !== undefined && topic.notes === patch.seen.notes)
      next = { ...next, notes: patch.notes, updatedAt: now }
    return next
  })

  const modules = [...plan.modules]
  let imported = 0
  const linked = new Set(topics.map((topic) => topic.notion?.pageId))
  for (const row of result.imports) {
    if (linked.has(row.pageId) || topics.length >= ROADMAP_LIMITS.topics)
      continue
    const title = clean(row.title, ROADMAP_LIMITS.title)
    if (!title) continue
    const wanted = bare(row.module)
    let section =
      modules.find(
        (item) => wanted && bare(moduleOption({ modules }, item.id)) === wanted
      ) ?? modules.find((item) => item.title === IMPORT_MODULE)
    if (!section) {
      section = {
        id: nextId(modules, "m"),
        title: IMPORT_MODULE,
        summary: "Topics you added to the Notion database.",
        project: "",
      }
      modules.push(section)
    }
    const added = newTopic(
      {
        id: nextId(topics, "t"),
        moduleId: section.id,
        title,
        notes: row.notes.slice(0, ROADMAP_LIMITS.notes),
        notion: {
          pageId: row.pageId,
          // What the row holds now; the next sync writes the rest, with the topic's id.
          base: {
            status: row.status,
            notes: row.notes.slice(0, ROADMAP_LIMITS.notes),
            studied: 0,
            review: null,
            due: null,
          },
          lessonSent: false,
        },
      },
      now
    )
    topics.push(withStatus(added, row.status))
    imported++
  }

  return { plan: { ...plan, modules, topics }, completed, imported }
}
