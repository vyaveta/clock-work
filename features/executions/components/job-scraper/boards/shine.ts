/** Shine, read with the browser. Result pages are numbered at the end of the path. */
import type { Page } from "playwright-core";
import { clean, keepFresh, matchesTitle, plural, slug, toPostedDate } from "../filters";
import type { BoardSession, JobBoard, OpenSession } from "./types";

const card = "article[class*='result-card_card']";

type Card = { href: string; title: string; company: string; location: string; posted: string };

export function shineBoard(openSession: OpenSession): JobBoard<Card, Page> {
  let session: BoardSession;

  // Code run in the page stays free of named inner functions: the worker's TypeScript loader would break them.
  const extractJobs = (page: Page) => page.evaluate((selector) => Array.from(document.querySelectorAll(selector), (element) => {
    const link = element.querySelector("a[class*='result-card_hit']");
    return {
      href: link?.getAttribute("href") ?? "",
      title: link?.textContent ?? "",
      company: element.querySelector("[class*='result-card_company']")?.textContent ?? "",
      location: Array.from(element.querySelectorAll("[class*='result-card_meta-text']")).at(-1)?.textContent ?? "",
      posted: element.querySelector("[class*='result-card_posted']")?.textContent ?? "",
    };
  }), card);

  return {
    source: "shine",
    extractJobs,
    async initialize() {
      session = await openSession();
    },
    async searchJobs({ title, location, freshness }) {
      const city = /^(?:india|remote)?$/i.test(location) ? "" : slug(location.split(",")[0]);
      const base = `https://www.shine.com/job-search/${slug(title)}-jobs${city ? `-in-${city}` : ""}`;
      // Shine lists by relevance; with a date limit, newest first finds the recent ones.
      const sort = freshness === "all" ? "" : "?sort=1";
      const found: Card[] = [];
      for (const [index, address] of [base, `${base}-2`, `${base}-3`].entries()) {
        try {
          const { page } = await session.visit(`${address}${sort}`, { ready: card });
          // Some cards may only load once scrolled to.
          await session.loadMore(page, card);
          const cards = await extractJobs(page);
          if (!cards.length) break;
          found.push(...cards);
        } catch (error) {
          // A later page failing does not discard the earlier ones.
          if (index === 0) throw error;
          break;
        }
      }
      return found;
    },
    normalizeJob(raw) {
      const title = clean(raw.title);
      if (!raw.href || !title) return undefined;
      const url = new URL(raw.href, "https://www.shine.com");
      url.search = "";
      return {
        title,
        company: clean(raw.company) || "Company not listed",
        location: clean(raw.location) || "Location not listed",
        url: url.toString(),
        source: "shine",
        postedAt: toPostedDate(raw.posted),
      };
    },
    select(jobs, { title, freshness }) {
      // Shine's search is loose: newest first, it mixes in roles such as "Python Developer" for "MERN Stack Developer".
      const matching = jobs.filter((job) => matchesTitle(job.title, title));
      return keepFresh(matching, freshness, jobs.length ? `${plural(jobs.length, "listing")}, none with a matching title` : "No listings for this title");
    },
    async close() {
      await session?.close();
    },
  };
}
