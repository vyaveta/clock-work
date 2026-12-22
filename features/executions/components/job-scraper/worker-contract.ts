/**
 * What the app asks the browser worker (worker/) to do, through Inngest. Both sides import this so they agree on
 * names and shapes. Pure: no browser and no server-only code.
 */
import { z } from "zod";
import type { DescriptionBatch } from "./description";
import type { SourceOutcome } from "./merge";

/** The worker's own Inngest app. */
export const workerAppId = "clockwork-scraper";

export const searchInput = z.object({
  title: z.string().trim().min(1).max(500),
  /** Empty for anywhere. */
  location: z.string().max(500),
  freshness: z.enum(["2days", "week", "all"]),
  sources: z.array(z.enum(["internshala", "shine", "indeed", "naukri"])).min(1).max(4),
});
export type SearchInput = z.infer<typeof searchInput>;
export type SearchOutput = { outcomes: SourceOutcome[] };

export const readInput = z.object({
  urls: z.array(z.url().max(2_000)).min(1).max(20),
  /** Sites that refused earlier in the run. */
  skipHosts: z.array(z.string().max(200)).max(20),
});
export type ReadInput = z.infer<typeof readInput>;
export type ReadOutput = DescriptionBatch;
