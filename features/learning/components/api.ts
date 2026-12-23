import type { LearningPlan, TopicVideo, WatchReport } from "../types"

/**
 * Sends what has been watched. `keepalive` lets the last report arrive while the page is closing. Answers null when
 * the server will not take this report however often it is sent, and throws when it is worth sending again.
 */
export async function sendWatch(
  report: WatchReport
): Promise<{ video: TopicVideo; plan: LearningPlan | null } | null> {
  const response = await fetch("/api/campaign/learning/watch", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(report),
    keepalive: true,
  })
  if (response.status >= 500 || response.status === 409)
    throw new Error("Progress was not saved yet.")
  return response.ok ? response.json() : null
}

/** Calls to the learning campaign's route handlers, which do the slow AI and Notion work. */
export async function learningPost<T>(
  route: "plans" | "topics" | "notion" | "files",
  body: Record<string, unknown>
): Promise<T> {
  const response = await fetch(`/api/campaign/learning/${route}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || !result)
    throw new Error(
      result?.error ??
        (response.status === 504
          ? "That took too long. Try again, or choose a faster model."
          : "Something went wrong. Try again.")
    )
  return result as T
}
