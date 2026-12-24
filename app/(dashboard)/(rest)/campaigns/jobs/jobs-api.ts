// The browser's side of the campaign page: deleting jobs (the server keeps every deleted one, see
// features/campaigns/server/delete-jobs.ts), and what came back for the emails (documentation/JOB_REPLIES.md).
import type { OutcomeChoice } from "@/features/campaigns/replies"

/** What a deletion did. `busy` jobs were left out because an email for them is being written or sent. */
export type DeleteResult = { deleted: number; busy: number; stamp: string | null }

async function call<T>(method: string, url: string, body: unknown, fallback: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal })
  const result = await response.json().catch(() => ({})) as T & { error?: string }
  if (!response.ok) throw new Error(result.error || fallback)
  return result
}

const post = <T,>(url: string, body: unknown, fallback: string, signal?: AbortSignal) => call<T>("POST", url, body, fallback, signal)

export const deleteJobsById = (ids: string[]) =>
  post<DeleteResult>("/api/campaign/jobs/delete", { ids }, "Could not delete the jobs.")

/** Deletes the jobs last found more than `days` days ago. */
export const deleteOldJobs = (days: number, keepEmailed: boolean) =>
  post<DeleteResult>("/api/campaign/jobs/delete", { olderThanDays: days, keepEmailed }, "Could not delete the jobs.")

/** How many jobs `deleteOldJobs` would delete, without deleting any. */
export const countOldJobs = (days: number, keepEmailed: boolean, signal?: AbortSignal) =>
  post<{ count: number; busy: number }>("/api/campaign/jobs/delete", { olderThanDays: days, keepEmailed, dryRun: true }, "Could not count the jobs.", signal)

/** Undo: brings back what one deletion removed, named by its `stamp`. */
export const restoreDeleted = (stamp: string) =>
  post<{ restored: number }>("/api/campaign/jobs/restore", { stamp }, "Could not bring the jobs back.")

/** Turns looking for answers on or off, and sets when a follow-up is drafted (0 for never). */
export const saveReplySettings = (on: boolean, followUpDays: number) =>
  call<{ on: boolean; followUpDays: number }>("PUT", "/api/campaign/replies", { on, followUpDays }, "Could not save this.")

/** Looks for answers now. `busy` when a check is running already, `more` when it goes on in the background. */
export const lookForReplies = () =>
  post<{ found?: number; followUps?: number; more?: boolean; busy?: boolean }>("/api/campaign/replies", {}, "Could not look for answers.")

/** Notes what an email came to, as the person says. */
export const saveOutcome = (id: string, outcome: OutcomeChoice) =>
  call<{ outcome: OutcomeChoice }>("PATCH", `/api/campaign/replies/${encodeURIComponent(id)}`, { outcome }, "Could not save what happened.")

/** Has a follow-up written. It waits on Review drafts; nothing is sent. */
export const writeFollowUp = (id: string) =>
  post<{ draftId: string }>(`/api/campaign/replies/${encodeURIComponent(id)}/follow-up`, {}, "Could not write a follow-up.")
