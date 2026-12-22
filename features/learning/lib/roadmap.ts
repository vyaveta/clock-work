import type { LearningPlan, Module, Topic } from "../types"

/**
 * Turning an AI's answer into a plan's modules and topics, and changing them afterwards. Pure.
 */

export const ROADMAP_LIMITS = {
  modules: 14,
  topics: 120,
  title: 120,
  summary: 400,
  project: 400,
  notes: 10_000,
  minMinutes: 10,
  maxMinutes: 600,
} as const

/** What the AI is asked to answer with (see server/prompts.ts). */
export type RoadmapDraft = {
  title: string
  summary: string
  modules: {
    title: string
    summary: string
    project: string
    topics: PartDraft[]
  }[]
}

export type PartDraft = {
  key: string
  title: string
  summary: string
  minutes: number
  difficulty: number
  needs: string[]
}

export const clean = (value: unknown, max: number) =>
  typeof value === "string"
    ? value.replace(/\s+/g, " ").trim().slice(0, max).trim()
    : ""

export function clampInt(
  value: unknown,
  min: number,
  max: number,
  fallback: number
) {
  const number = Math.round(Number(value))
  return Number.isFinite(number) && number > 0
    ? Math.min(max, Math.max(min, number))
    : fallback
}

export const estimate = (value: unknown) =>
  clampInt(value, ROADMAP_LIMITS.minMinutes, ROADMAP_LIMITS.maxMinutes, 30)

export function newTopic(
  fields: Pick<Topic, "id" | "moduleId" | "title"> & Partial<Topic>,
  now: string
): Topic {
  return {
    summary: "",
    minutes: 30,
    difficulty: 2,
    prerequisites: [],
    status: "todo",
    studied: 0,
    notes: "",
    quiz: null,
    review: null,
    completedAt: null,
    updatedAt: now,
    hasLesson: false,
    notion: null,
    ...fields,
  }
}

/** The next free id with this prefix: "t12" after "t11". */
export function nextId(items: { id: string }[], prefix: string) {
  const highest = items.reduce((max, { id }) => {
    const number = id.startsWith(prefix) ? Number(id.slice(prefix.length)) : 0
    return Number.isInteger(number) && number > max ? number : max
  }, 0)
  return `${prefix}${highest + 1}`
}

/**
 * The AI's answer as a plan's roadmap. Empty titles are dropped, sizes are held in bounds, and a topic may only need
 * one that comes before it, so the roadmap can never go in a circle.
 */
export function buildRoadmap(
  draft: RoadmapDraft,
  now: string
): Pick<LearningPlan, "title" | "summary" | "modules" | "topics"> {
  const modules: Module[] = []
  const topics: Topic[] = []
  /** The AI's own keys, to the ids given here. */
  const ids = new Map<string, string>()

  for (const part of draft.modules ?? []) {
    if (modules.length >= ROADMAP_LIMITS.modules) break
    const title = clean(part?.title, ROADMAP_LIMITS.title)
    const list = (part?.topics ?? []).filter((topic) =>
      clean(topic?.title, ROADMAP_LIMITS.title)
    )
    if (!title || !list.length) continue
    const moduleId = `m${modules.length + 1}`
    modules.push({
      id: moduleId,
      title,
      summary: clean(part.summary, ROADMAP_LIMITS.summary),
      project: clean(part.project, ROADMAP_LIMITS.project),
    })
    for (const item of list) {
      if (topics.length >= ROADMAP_LIMITS.topics) break
      const id = `t${topics.length + 1}`
      const needs = (Array.isArray(item.needs) ? item.needs : [])
        .map((key) => ids.get(String(key).trim().toLowerCase()))
        .filter((found): found is string => Boolean(found))
      topics.push(
        newTopic(
          {
            id,
            moduleId,
            title: clean(item.title, ROADMAP_LIMITS.title),
            summary: clean(item.summary, ROADMAP_LIMITS.summary),
            minutes: estimate(item.minutes),
            difficulty: clampInt(item.difficulty, 1, 3, 2),
            prerequisites: [...new Set(needs)].slice(0, 5),
          },
          now
        )
      )
      const key = String(item.key ?? "")
        .trim()
        .toLowerCase()
      if (key && !ids.has(key)) ids.set(key, id)
    }
  }

  return {
    title: clean(draft.title, ROADMAP_LIMITS.title),
    summary: clean(draft.summary, ROADMAP_LIMITS.summary),
    // A module left without topics by the cap would be an empty step.
    modules: modules.filter((module) =>
      topics.some((topic) => topic.moduleId === module.id)
    ),
    topics,
  }
}

/** Topics in the order they are learned: module by module. */
export function orderedTopics(
  plan: Pick<LearningPlan, "modules" | "topics">
): Topic[] {
  return plan.modules.flatMap((module) =>
    plan.topics.filter((topic) => topic.moduleId === module.id)
  )
}

/** "2.3" for the third topic of the second module, by topic id. */
export function topicNumbers(plan: Pick<LearningPlan, "modules" | "topics">) {
  const numbers = new Map<string, string>()
  plan.modules.forEach((module, m) => {
    plan.topics
      .filter((topic) => topic.moduleId === module.id)
      .forEach((topic, t) => numbers.set(topic.id, `${m + 1}.${t + 1}`))
  })
  return numbers
}

export const topicMap = (topics: Topic[]) =>
  new Map(topics.map((topic) => [topic.id, topic]))

/**
 * "Break it down": smaller topics to learn before this one, in a chain. The topic stays, needs the last of them, and
 * is left with a short wrap-up of its own.
 */
export function addPartsBefore(
  plan: LearningPlan,
  topicId: string,
  parts: Omit<PartDraft, "key" | "needs">[],
  now: string
): LearningPlan {
  const index = plan.topics.findIndex((topic) => topic.id === topicId)
  if (index < 0) return plan
  const parent = plan.topics[index]
  const room = ROADMAP_LIMITS.topics - plan.topics.length
  const added: Topic[] = []
  for (const part of parts.slice(0, Math.max(0, room))) {
    const title = clean(part.title, ROADMAP_LIMITS.title)
    if (!title) continue
    const id = nextId([...plan.topics, ...added], "t")
    added.push(
      newTopic(
        {
          id,
          moduleId: parent.moduleId,
          title,
          summary: clean(part.summary, ROADMAP_LIMITS.summary),
          minutes: estimate(part.minutes),
          difficulty: clampInt(part.difficulty, 1, 3, 2),
          prerequisites: added.length
            ? [added[added.length - 1].id]
            : parent.prerequisites,
        },
        now
      )
    )
  }
  if (!added.length) return plan
  const wrapped: Topic = {
    ...parent,
    prerequisites: [...parent.prerequisites, added[added.length - 1].id],
    minutes: Math.max(15, Math.round(parent.minutes / 4)),
  }
  return {
    ...plan,
    topics: [
      ...plan.topics.slice(0, index),
      ...added,
      wrapped,
      ...plan.topics.slice(index + 1),
    ],
  }
}

/** A topic the person adds themselves, at the end of a module. */
export function addTopicTo(
  plan: LearningPlan,
  moduleId: string,
  fields: { title: string; minutes: number; summary?: string },
  now: string
): { plan: LearningPlan; id: string } | null {
  const title = clean(fields.title, ROADMAP_LIMITS.title)
  if (!title || !plan.modules.some((module) => module.id === moduleId))
    return null
  if (plan.topics.length >= ROADMAP_LIMITS.topics) return null
  const topic = newTopic(
    {
      id: nextId(plan.topics, "t"),
      moduleId,
      title,
      summary: clean(fields.summary, ROADMAP_LIMITS.summary),
      minutes: estimate(fields.minutes),
    },
    now
  )
  const last = plan.topics.findLastIndex((item) => item.moduleId === moduleId)
  const at = last < 0 ? plan.topics.length : last + 1
  return {
    plan: {
      ...plan,
      topics: [...plan.topics.slice(0, at), topic, ...plan.topics.slice(at)],
    },
    id: topic.id,
  }
}

/** Removes a topic. Whatever needed it now needs what it needed; a module left empty goes too. */
export function removeTopicFrom(
  plan: LearningPlan,
  topicId: string
): LearningPlan {
  const removed = plan.topics.find((topic) => topic.id === topicId)
  if (!removed) return plan
  const topics = plan.topics
    .filter((topic) => topic.id !== topicId)
    .map((topic) =>
      topic.prerequisites.includes(topicId)
        ? {
            ...topic,
            prerequisites: [
              ...new Set([
                ...topic.prerequisites.filter((id) => id !== topicId),
                ...removed.prerequisites,
              ]),
            ].filter((id) => id !== topic.id),
          }
        : topic
    )
  return {
    ...plan,
    topics,
    modules: plan.modules.filter((module) =>
      topics.some((topic) => topic.moduleId === module.id)
    ),
  }
}
