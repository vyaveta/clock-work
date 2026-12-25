/**
 * What Clock Work can have this computer do: search job boards, and read their listing pages. Anything else is
 * refused here, whatever the app asks for, and the browser opens no other site than those boards (browser.ts).
 */
import { TASK_LIMIT_MS } from "@/features/computers/protocol";
import { browserBoards } from "@/features/executions/components/job-scraper/boards/browser";
import { readListingPages } from "@/features/executions/components/job-scraper/boards/listing-page";
import { runBoard } from "@/features/executions/components/job-scraper/boards/run";
import { boardNames } from "@/features/executions/components/job-scraper/catalog";
import { describeFailure, type SourceOutcome } from "@/features/executions/components/job-scraper/merge";
import { readInput, searchInput, type SearchInput, type SearchOutput } from "@/features/executions/components/job-scraper/worker-contract";
import type { BrowserPool } from "./browser";
import type { Log } from "./log";

/** How long one board may take before the search goes on without it. */
const boardTimeoutMs = 2 * 60_000;
/** Pages not read by then are left for the next run, so what was read still arrives in time. */
const readingMs = TASK_LIMIT_MS - 2 * 60_000;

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

export type Outcome = { result: unknown } | { error: string };

/** Does one task and says what came of it. Never throws. */
export function createTasks(pool: BrowserPool, { say, log }: { say: (text: string) => void; log: Log }) {
  const kinds: Record<string, (input: unknown) => Promise<unknown>> = {
    async "job-search"(input) {
      const search = searchInput.parse(input);
      const names = search.sources.map((source) => boardNames[source]).join(", ");
      say(`Searching ${names} for "${search.title}"${search.location ? ` in ${search.location}` : ""}`);
      const started = Date.now();
      const found = await searchBoards(pool, search, log);
      const parts = found.outcomes.map(({ source, jobs, error }) => `${boardNames[source]}: ${error ? "nothing" : jobs.length}`);
      say(`Done in ${Math.round((Date.now() - started) / 1000)} s. ${parts.join(", ")}`);
      return found;
    },
    async "job-pages"(input) {
      const { urls } = readInput.parse(input);
      say(`Reading ${urls.length} job ${urls.length === 1 ? "page" : "pages"}`);
      const read = await readListingPages(urls, (source) => pool.open(source), { deadline: Date.now() + readingMs });
      say(`Read ${Object.keys(read.descriptions).length} of ${urls.length}`);
      return read;
    },
  };
  return async ({ kind, input }: { kind: string; input: unknown }): Promise<Outcome> => {
    if (!Object.hasOwn(kinds, kind)) return { error: "the program on your computer is too old for this. Update it" };
    try {
      return { result: await kinds[kind](input) };
    } catch (error) {
      log("task.failed", { kind, error });
      const message = error instanceof Error && error.name !== "ZodError" ? error.message.split("\n")[0] : "your computer could not read the task";
      return { error: message.slice(0, 500) };
    }
  };
}
