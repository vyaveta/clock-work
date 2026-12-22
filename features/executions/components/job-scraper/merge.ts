/** Puts the sources' results together: one report per source, and each opening once. Pure. */
import { boardNames } from "./catalog";
import type { JobListing } from "./listing";
import type { JobSource } from "./types";

/** What one source gave: listings, or why there are none. `error` is set when it could not be searched. */
export type SourceOutcome = { source: JobSource; jobs: JobListing[]; note?: string; error?: string };

/** What one board gave: the number of listings kept, or why there are none. */
export type SourceReport = { source: JobSource; found: number; note?: string };

/** A board's failure in plain words. */
export function describeFailure(source: JobSource, reason: unknown) {
  const name = boardNames[source];
  const message = (reason instanceof Error ? reason.message : "Unable to load this job board").split("\n")[0];
  const status = Number(message.match(/HTTP (\d{3})/)?.[1]);
  if (status === 403) return `${name} blocks automated requests (HTTP 403)`;
  if (status === 429 || status === 999) return `${name} is limiting requests right now. Try again in a few minutes`;
  if (status) return `${name} returned HTTP ${status}`;
  // Before the timeout check: Chrome's ERR_ABORTED is not a slow answer.
  if (/net::ERR_/.test(message)) return `Could not reach ${name}`;
  if (/timeout|aborted/i.test(message)) return `${name} did not answer in time`;
  return message;
}

const roleKey = (job: JobListing) => [job.title, job.company, job.location.split(",")[0]]
  .map((part) => part.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()).join("|");

/** In the order the sources were chosen, whoever searched them. */
export function mergeOutcomes(sources: JobSource[], outcomes: SourceOutcome[]) {
  const ordered = sources.map((source): SourceOutcome => outcomes.find((outcome) => outcome.source === source)
    ?? { source, jobs: [], error: `${boardNames[source]} was not searched` });

  const reports: SourceReport[] = ordered.map(({ source, jobs, note, error }) => error
    ? { source, found: 0, note: error }
    : { source, found: jobs.length, ...(note ? { note } : {}) });
  const errors = ordered.flatMap(({ source, error }) => error ? [{ source, message: error }] : []);

  // The same opening listed on two boards is kept once, from the first board.
  const unique = new Map<string, JobListing>();
  const roles = new Set<string>();
  for (const job of ordered.flatMap((outcome) => outcome.error ? [] : outcome.jobs)) {
    const role = roleKey(job);
    if (unique.has(job.url) || (job.company !== "Company not listed" && roles.has(role))) continue;
    unique.set(job.url, job);
    roles.add(role);
  }
  return { jobs: [...unique.values()], errors, sources: reports };
}
