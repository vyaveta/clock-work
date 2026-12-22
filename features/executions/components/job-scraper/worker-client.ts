/**
 * Asks the browser worker (worker/) for what needs a real browser. When it is not running, the step still finishes
 * with the other sources and says why these are missing; a run nobody is watching waits for it first. These
 * messages are read by everyone who uses the app.
 */
import { referenceFunction } from "inngest";
import type { StepTools } from "@/features/executions/types";
import { WAIT_STEP } from "@/inngest/step-scope";
import { boardNames } from "./catalog";
import type { SourceOutcome } from "./merge";
import { workerAppId, type ReadInput, type ReadOutput, type SearchInput, type SearchOutput } from "./worker-contract";

const ping = referenceFunction({ appId: workerAppId, functionId: "ping" });
const search = referenceFunction({ appId: workerAppId, functionId: "search-boards" });
const read = referenceFunction({ appId: workerAppId, functionId: "read-descriptions" });

const missing = (input: SearchInput, why: string): SourceOutcome[] =>
  input.sources.map((source) => ({ source, jobs: [], error: `${boardNames[source]} ${why}` }));

/** How long a run nobody is watching waits for the worker, counted from when the run was asked for. */
export const WAIT_HOURS = 12;

/** What a run nobody is watching does when the worker is off. */
export type Patience = {
  /** Keep looking for the worker until this time (milliseconds since 1970). A time already past means don't wait. */
  until: number;
  /** "waiting" when a wait starts, "skipped" when the sources are given up on. Must not throw. */
  tell: (stage: "waiting" | "skipped") => Promise<void>;
  /** Called when the worker answers after a wait: throws if the run should not carry on after all. */
  resume: () => Promise<unknown>;
};

/** When to look for the worker again: every 10 minutes for the first hour, then every half hour. */
export function waitTimes(from: number, until: number) {
  const times: number[] = [];
  for (let at = from; at < until;) {
    at = Math.min(at + (at - from < 60 * 60_000 ? 10 : 30) * 60_000, until);
    times.push(at);
  }
  return times;
}

/** Whether the worker answers. At once when it runs; without it a search would wait its full time for nothing. */
async function answers(step: StepTools, id: string) {
  try {
    await step.invoke(id, { function: ping, data: {}, timeout: "1m" });
    return true;
  } catch {
    return false;
  }
}

/** Looks for the worker until it answers or the time is up. The waiting itself costs nothing: the run sleeps. */
async function waitForWorker(step: StepTools, nodeId: string, patience: Patience) {
  // Read in a step, so that a replay of the run works out the same times.
  const from = await step.run(`job-scraper-${WAIT_STEP}-from-${nodeId}`, () => Date.now());
  const times = waitTimes(from, patience.until);
  if (!times.length) return { up: false, waited: false };
  await patience.tell("waiting");
  for (const [index, at] of times.entries()) {
    await step.sleepUntil(`job-scraper-${WAIT_STEP}-${nodeId}-${index}`, new Date(at));
    if (await answers(step, `job-scraper-${WAIT_STEP}-ping-${nodeId}-${index}`)) {
      await patience.resume();
      return { up: true, waited: true };
    }
  }
  return { up: false, waited: true };
}

/** The sources read with a browser, searched by the worker. */
export async function searchOnWorker(step: StepTools, nodeId: string, input: SearchInput, patience?: Patience): Promise<SourceOutcome[]> {
  let up = await answers(step, `job-scraper-worker-ping-${nodeId}`);
  let waited = false;
  if (!up && patience) ({ up, waited } = await waitForWorker(step, nodeId, patience));
  if (!up) {
    await patience?.tell("skipped");
    return missing(input, `needs the job search worker, which ${waited ? "did not come back in time" : "is not running"}`);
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
