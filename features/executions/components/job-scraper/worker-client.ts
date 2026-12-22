/**
 * Asks the browser worker (worker/) for what needs a real browser. When it is not running, the step still finishes
 * with the other sources and says why these are missing. These messages are read by everyone who uses the app.
 */
import { referenceFunction } from "inngest";
import type { StepTools } from "@/features/executions/types";
import { boardNames } from "./catalog";
import type { SourceOutcome } from "./merge";
import { workerAppId, type ReadInput, type ReadOutput, type SearchInput, type SearchOutput } from "./worker-contract";

const ping = referenceFunction({ appId: workerAppId, functionId: "ping" });
const search = referenceFunction({ appId: workerAppId, functionId: "search-boards" });
const read = referenceFunction({ appId: workerAppId, functionId: "read-descriptions" });

const missing = (input: SearchInput, why: string): SourceOutcome[] =>
  input.sources.map((source) => ({ source, jobs: [], error: `${boardNames[source]} ${why}` }));

/** The sources read with a browser, searched by the worker. */
export async function searchOnWorker(step: StepTools, nodeId: string, input: SearchInput): Promise<SourceOutcome[]> {
  try {
    // Answers at once when the worker runs. Without it a search would wait its full time for nothing.
    await step.invoke(`job-scraper-worker-ping-${nodeId}`, { function: ping, data: {}, timeout: "1m" });
  } catch {
    return missing(input, "needs the job search worker, which is not running");
  }
  try {
    const result = await step.invoke(`job-scraper-worker-search-${nodeId}`, { function: search, data: input, timeout: "10m" });
    return (result as SearchOutput).outcomes;
  } catch {
    return missing(input, "was not searched: the job search worker did not finish");
  }
}

/** One batch of listing pages, or nothing when the worker stopped answering. */
export async function readOnWorker(step: StepTools, nodeId: string, batch: number, input: ReadInput): Promise<ReadOutput | undefined> {
  try {
    return await step.invoke(`job-scraper-worker-read-${nodeId}-${batch}`, { function: read, data: input, timeout: "6m" }) as ReadOutput;
  } catch {
    return undefined;
  }
}
