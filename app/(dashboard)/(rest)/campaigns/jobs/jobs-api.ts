// The browser's side of deleting jobs. The server keeps every deleted job (see features/campaigns/server/delete-jobs.ts).

/** What a deletion did. `busy` jobs were left out because an email for them is being written or sent. */
export type DeleteResult = { deleted: number; busy: number; stamp: string | null }

async function post<T>(url: string, body: unknown, fallback: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal })
  const result = await response.json().catch(() => ({})) as T & { error?: string }
  if (!response.ok) throw new Error(result.error || fallback)
  return result
}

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
