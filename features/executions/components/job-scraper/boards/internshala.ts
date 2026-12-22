/**
 * Internshala, read with the browser. Jobs and internships are separate lists, numbered in the path
 * (its robots.txt does not allow query strings).
 */
import type { Page } from "playwright-core";
import { clean, inPlace, keepFresh, plural, slug, toPostedDate } from "../filters";
import type { BoardSession, JobBoard, OpenSession } from "./types";

const card = ".individual_internship[id^=individual_internship]";
/** Pages read of each list, 40 listings a page. */
const maxPages = 3;

type Card = { href: string; title: string; employmentType: string; company: string; location: string; posted: string };

export function internshalaBoard(openSession: OpenSession): JobBoard<Card, Page> {
  let session: BoardSession;

  // Code run in the page stays free of named inner functions: the worker's TypeScript loader would break them.
  const extractJobs = (page: Page) => page.evaluate((selector) => Array.from(document.querySelectorAll(selector), (element) => {
    const link = element.querySelector(".job-title-href");
    return {
      href: link?.getAttribute("href") ?? "",
      title: link?.textContent ?? "",
      employmentType: element.getAttribute("employment_type") ?? "",
      company: element.querySelector(".company-name")?.textContent ?? "",
      location: element.querySelector(".locations")?.textContent ?? "",
      posted: element.querySelector(".status-info, .status-success, .status-inactive")?.textContent ?? "",
    };
  }), card);

  return {
    source: "internshala",
    extractJobs,
    async initialize() {
      session = await openSession();
    },
    async searchJobs({ title, location }) {
      // Both Indian sites cover the whole country, so "India" means no place filter.
      const city = /^(?:india|remote)?$/i.test(location) ? "" : slug(location.split(",")[0]);
      const lists = ["jobs", "internships"].map((kind) => ({ address: `https://internshala.com/${kind}/keywords-${slug(title)}/${city ? `in-${city}/` : ""}`, done: false }));
      const found: Card[] = [];
      const seen = new Set<string>();

      // A page of each list in turn, so the first pages of both come first.
      for (let number = 1; number <= maxPages; number += 1) {
        for (const [index, list] of lists.entries()) {
          if (list.done) continue;
          try {
            const { page, url } = await session.visit(number === 1 ? list.address : `${list.address}page-${number}/`, { ready: card });
            // Internshala may redirect the first page; later pages are numbered under where it landed.
            if (number === 1) list.address = url.endsWith("/") ? url : `${url}/`;
            // Past the last page it sends the visitor back to an earlier one.
            else if (!url.includes(`/page-${number}/`)) {
              list.done = true;
              continue;
            }
            // Some cards may only load once scrolled to.
            await session.loadMore(page, card);
            const cards = await extractJobs(page);
            const fresh = cards.filter((item) => !seen.has(item.href));
            for (const item of fresh) seen.add(item.href);
            found.push(...fresh);
            if (!fresh.length) list.done = true;
          } catch (error) {
            // Without the first list there is nothing to show; anything later only ends that list.
            if (number === 1 && index === 0) throw error;
            list.done = true;
          }
        }
      }
      return found;
    },
    normalizeJob(raw) {
      const title = clean(raw.title);
      if (!raw.href || !title) return undefined;
      return {
        title: raw.employmentType === "internship" ? `${title} (Internship)` : title,
        company: clean(raw.company) || "Company not listed",
        location: clean(raw.location) || "Location not listed",
        url: new URL(raw.href, "https://internshala.com").toString(),
        source: "internshala",
        // The card only has a teaser; the full description comes from the listing's page.
        postedAt: toPostedDate(raw.posted),
      };
    },
    select(jobs, { location, freshness }) {
      const nearby = jobs.filter((job) => inPlace(job.location, /^india$/i.test(location) ? "" : location));
      return keepFresh(nearby, freshness, jobs.length ? `${plural(jobs.length, "listing")}, none in ${location}` : "No listings for this title");
    },
    async close() {
      await session?.close();
    },
  };
}
