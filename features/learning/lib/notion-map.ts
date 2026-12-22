import type { LearningPlan, TopicStatus } from "../types"

/** How the learning campaign's values look in Notion, and which side wins when both changed. Pure. */

export const NOTION_STATUS: Record<TopicStatus, string> = {
  todo: "To learn",
  learning: "Learning",
  done: "Done",
}

/** The columns of the database made in Notion. Renaming one there stops it being synced. */
export const COLUMNS = {
  title: "Topic",
  status: "Status",
  module: "Module",
  order: "Order",
  minutes: "Minutes",
  studied: "Studied",
  difficulty: "Difficulty",
  review: "Next review",
  due: "Target date",
  notes: "Notes",
  id: "Topic ID",
} as const

export const DIFFICULTY = ["Easy", "Medium", "Hard"] as const

/** What a status chosen in Notion means here, including ones a person may have added. */
export function statusFromNotion(name: string): TopicStatus | null {
  const value = name.trim().toLowerCase()
  if (["to learn", "not started", "to do", "todo", "backlog"].includes(value))
    return "todo"
  if (["learning", "in progress", "doing", "studying"].includes(value))
    return "learning"
  if (["done", "complete", "completed", "mastered", "learned"].includes(value))
    return "done"
  return null
}

/** A select option's name can't have a comma, and holds 100 characters. */
export const optionName = (value: string) =>
  value
    .replace(/\s*,\s*/g, " · ")
    .slice(0, 100)
    .trim() || "Untitled"

/** A module as an option of the Module column: "2. Async". */
export const moduleOption = (
  plan: Pick<LearningPlan, "modules">,
  moduleId: string
) => {
  const index = plan.modules.findIndex((module) => module.id === moduleId)
  return optionName(`${index + 1}. ${plan.modules[index]?.title ?? ""}`)
}

/**
 * Three-way merge of one value: `base` is what both sides last agreed on. The side that changed wins; when both did,
 * the later edit does (`remoteNewer`).
 */
export function merge<T>(
  base: T,
  local: T,
  remote: T,
  remoteNewer: boolean
): { value: T; from: "same" | "local" | "remote" } {
  if (local === remote) return { value: local, from: "same" }
  if (remote === base) return { value: local, from: "local" }
  if (local === base) return { value: remote, from: "remote" }
  return remoteNewer
    ? { value: remote, from: "remote" }
    : { value: local, from: "local" }
}
