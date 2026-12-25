/** The shape every job source module has. Only types: nothing here loads a browser. */
import type { Page } from "playwright-core";
import type { JobListing } from "../listing";
import type { JobFreshness, JobSource } from "../types";

/** `location` is empty for "anywhere". */
export type SearchQuery = { title: string; location: string; freshness: JobFreshness };

/** Listings from one source, and why there are none when the list is empty. */
export type SourceResult = { jobs: JobListing[]; note?: string };

/**
 * One job source, made for one search. `runBoard` calls initialize, searchJobs, normalizeJob for each listing,
 * select, and then close (also when something failed).
 */
export type JobBoard<Raw = unknown, Input = unknown> = {
  source: JobSource;
  /** Gets ready to search. A source read with a browser opens its own browser context here. */
  initialize?(): Promise<void>;
  /** Visits the source and returns its listings as it shows them, reading each page or response with extractJobs. */
  searchJobs(query: SearchQuery): Promise<Raw[]>;
  extractJobs(input: Input): Raw[] | Promise<Raw[]>;
  /** A listing in the app's shape, or nothing when it is not a usable listing for this search. */
  normalizeJob(raw: Raw, query: SearchQuery): JobListing | undefined;
  /** Keeps the listings that fit the search, and says why when none do. */
  select(jobs: JobListing[], query: SearchQuery): SourceResult;
  close?(): Promise<void>;
};

/** A board's own browser context, given by the program on the person's computer (worker/browser.ts). */
export type BoardSession = {
  /**
   * Opens a page and waits for `ready` to show on it. Throws SiteRefusedError when robots.txt or the site does
   * not allow the visit, which is never tried again; other failed loads are, up to `attempts` times.
   */
  visit(url: string, options: { ready: string; attempts?: number }): Promise<{ page: Page; url: string }>;
  /** Scrolls down until no more elements matching `items` appear, for lists that load as you scroll. */
  loadMore(page: Page, items: string): Promise<void>;
  close(): Promise<void>;
};

export type OpenSession = () => Promise<BoardSession>;
