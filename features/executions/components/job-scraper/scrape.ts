/**
 * The part of a job search that runs in the app: the sources that need no browser. Sources read with a browser are
 * searched on the workflow owner's own computer (own-computer.ts asks it). documentation/JOB_SCRAPER.md has the
 * whole picture.
 */
import "server-only";

import { appBoards } from "./boards/app";
import { runBoard } from "./boards/run";
import { supportedSources, type InAppSource } from "./catalog";
import { describeFailure, type SourceOutcome } from "./merge";
import type { JobFreshness, JobSource } from "./types";

export type { JobSource };
export type { JobListing } from "./listing";

export function normalizeJobSources(sources: unknown): JobSource[] {
  if (!Array.isArray(sources)) return [...supportedSources];
  const validSources = [...new Set(sources.filter(
    (source): source is JobSource => typeof source === "string" && supportedSources.includes(source as JobSource),
  ))];
  return validSources.length ? validSources : [...supportedSources];
}

/** "Anywhere" means no place filter. */
export const searchPlace = (location: string) => /^anywhere$/i.test(location) ? "" : location;

/** Searches the in-app sources side by side. A source that fails says why; the others still count. */
export async function searchInApp(title: string, location: string, sources: InAppSource[], freshness: JobFreshness): Promise<SourceOutcome[]> {
  const query = { title, location: searchPlace(location), freshness };
  return Promise.all(sources.map(async (source): Promise<SourceOutcome> => {
    try {
      return { source, ...await runBoard(appBoards[source](), query) };
    } catch (error) {
      return { source, jobs: [], error: describeFailure(source, error) };
    }
  }));
}
