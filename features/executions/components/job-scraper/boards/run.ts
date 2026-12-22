import type { JobListing } from "../listing";
import type { JobBoard, SearchQuery, SourceResult } from "./types";

/** Rejects with a "timeout" error when `work` takes longer than `ms`. */
export async function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`timeout after ${ms} ms`)), ms);
  });
  try {
    return await Promise.race([work, limit]);
  } finally {
    clearTimeout(timer);
  }
}

/** One source's whole search. `timeoutMs` limits the searching, not the wait to get ready. */
export async function runBoard<Raw, Input>(board: JobBoard<Raw, Input>, query: SearchQuery, { timeoutMs }: { timeoutMs?: number } = {}): Promise<SourceResult> {
  try {
    await board.initialize?.();
    const search = board.searchJobs(query);
    // Closing the board ends a search that ran out of time; its own error then has nowhere else to go.
    search.catch(() => undefined);
    const found = timeoutMs ? await withTimeout(search, timeoutMs) : await search;

    const jobs = new Map<string, JobListing>();
    for (const raw of found) {
      const job = board.normalizeJob(raw, query);
      if (job) jobs.set(job.url, job);
    }
    return board.select([...jobs.values()], query);
  } finally {
    await board.close?.();
  }
}
