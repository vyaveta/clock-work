/** What the worker offers the app, as Inngest functions the app invokes (worker-contract.ts has the shapes). */
import { invoke, type Inngest } from "inngest";
import { z } from "zod";
import { browserBoards } from "@/features/executions/components/job-scraper/boards/browser";
import { readListingPages } from "@/features/executions/components/job-scraper/boards/listing-page";
import { runBoard } from "@/features/executions/components/job-scraper/boards/run";
import { describeFailure, type SourceOutcome } from "@/features/executions/components/job-scraper/merge";
import { readInput, searchInput, type SearchInput, type SearchOutput } from "@/features/executions/components/job-scraper/worker-contract";
import type { BrowserPool } from "./browser";
import type { Log } from "./log";

/** How long one board may take before the search goes on without it. */
const boardTimeoutMs = 2 * 60_000;

/** The boards side by side, a few at a time (the pool decides). A board that fails says why; the others still count. */
export async function searchBoards(pool: BrowserPool, { title, location, freshness, sources }: SearchInput, log: Log, timeoutMs = boardTimeoutMs): Promise<SearchOutput> {
  const outcomes = await Promise.all(sources.map(async (source): Promise<SourceOutcome> => {
    const started = Date.now();
    try {
      const board = browserBoards[source](() => pool.open(source));
      const result = await runBoard(board, { title, location, freshness }, { timeoutMs });
      log("search.done", { source, found: result.jobs.length, note: result.note, ms: Date.now() - started });
      return { source, ...result };
    } catch (error) {
      log("search.failed", { source, error, ms: Date.now() - started });
      return { source, jobs: [], error: describeFailure(source, error) };
    }
  }));
  return { outcomes };
}

export function createScraperFunctions(inngest: Inngest.Any, pool: BrowserPool, log: Log) {
  return [
    // Lets the app tell quickly whether the worker is running, before it waits for a search.
    inngest.createFunction(
      { id: "ping", triggers: [invoke(z.object({}))] },
      async () => ({ ok: true }),
    ),
    inngest.createFunction(
      { id: "search-boards", triggers: [invoke(searchInput)], concurrency: { limit: 2 }, retries: 1 },
      async ({ event }) => searchBoards(pool, searchInput.parse(event.data), log),
    ),
    inngest.createFunction(
      { id: "read-descriptions", triggers: [invoke(readInput)], concurrency: { limit: 2 }, retries: 1 },
      async ({ event }) => {
        const { urls, skipHosts } = readInput.parse(event.data);
        const batch = await readListingPages(urls, skipHosts, (source) => pool.open(source));
        log("descriptions.done", { asked: urls.length, read: Object.keys(batch.descriptions).length, limited: batch.limited });
        return batch;
      },
    ),
  ];
}
