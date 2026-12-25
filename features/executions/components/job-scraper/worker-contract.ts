/**
 * What a job search asks of someone's own computer (worker/), and what it gives back. The app and the program on the
 * computer both import this, so they agree on the shapes. Pure: no browser and no server-only code.
 */
import { z } from "zod";
import type { DescriptionBatch } from "./description";
import type { SourceOutcome } from "./merge";

const browserSource = z.enum(["internshala", "shine", "indeed", "naukri"]);
/** The most listing pages read in one go. */
export const MAX_PAGES = 60;
const link = z.url({ protocol: /^https$/ }).max(2_000);

export const searchInput = z.object({
  title: z.string().trim().min(1).max(500),
  /** Empty for anywhere. */
  location: z.string().max(500),
  freshness: z.enum(["2days", "week", "all"]),
  sources: z.array(browserSource).min(1).max(4),
});
export type SearchInput = z.infer<typeof searchInput>;
export type SearchOutput = { outcomes: SourceOutcome[] };

export const readInput = z.object({ urls: z.array(link).min(1).max(MAX_PAGES) });
export type ReadInput = z.infer<typeof readInput>;
export type ReadOutput = DescriptionBatch;

// What comes back was made on a computer that isn't ours, so it is checked like anything else people send.
const clipped = (max: number) => z.string().transform((value) => value.slice(0, max));

const listing = z.object({
  title: clipped(500).pipe(z.string().min(1)),
  company: clipped(300),
  location: clipped(500),
  url: link,
  source: browserSource,
  companyWebsite: link.optional().catch(undefined),
  hrEmails: z.array(z.string().max(320)).max(20).optional().catch(undefined),
  description: clipped(12_000).optional().catch(undefined),
  postedAt: z.string().regex(/^(?:\d{4}-\d{2}-\d{2})?$/).optional().catch(undefined),
});

export const searchOutput = z.object({
  outcomes: z.array(z.object({
    source: browserSource,
    // A listing that can't be read is left out; the others still count.
    jobs: z.array(z.unknown()).max(2_000).transform((jobs) => jobs.flatMap((job) => {
      const read = listing.safeParse(job);
      return read.success ? [read.data] : [];
    })),
    note: clipped(500).optional(),
    error: clipped(500).optional(),
  })).max(4),
}) satisfies z.ZodType<SearchOutput>;

export const readOutput = z.object({
  descriptions: z.record(z.string().max(2_000), clipped(12_000)),
  limited: z.array(z.string().max(253)).max(MAX_PAGES),
  left: z.number().int().min(0).max(MAX_PAGES),
}) satisfies z.ZodType<ReadOutput>;
