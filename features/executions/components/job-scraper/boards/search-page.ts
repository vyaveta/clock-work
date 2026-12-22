/**
 * A results page that is read by its structured data, or else by its listing cards: Indeed and Naukri. Both
 * refused automated visits when this was written (documentation/JOB_SCRAPER.md), which the step reports.
 */
import type { Page } from "playwright-core";
import { boardNames } from "../catalog";
import { keepFresh, toPostedDate } from "../filters";
import { absoluteUrl, canonicalJobUrl, companyWebsite, extractHrEmails, jsonLdListings, type JobListing } from "../listing";
import type { BoardSession, JobBoard, OpenSession, SearchQuery } from "./types";

type Card = {
  href: string; title: string; company: string; companyHref: string; location: string;
  posted: string; description: string; text: string; mailtos: string[]; base: string;
};
type Found = { listing: JobListing } | { card: Card };

type SearchPage = {
  source: "indeed" | "naukri";
  url: (query: SearchQuery) => string;
  /** Tried in order; the first that finds cards is used. */
  cards: string[];
};

function searchPageBoard({ source, url, cards }: SearchPage, openSession: OpenSession): JobBoard<Found, { page: Page; base: string }> {
  let session: BoardSession;

  const extractJobs = async ({ page, base }: { page: Page; base: string }): Promise<Found[]> => {
    const scripts = await page.evaluate(() => Array.from(document.querySelectorAll("script[type='application/ld+json']"), (script) => script.textContent ?? ""));
    const structured = jsonLdListings(scripts, source, base);
    if (structured.length) return structured.map((listing) => ({ listing }));

    // Code run in the page stays free of named inner functions: the worker's TypeScript loader would break them.
    const found = await page.evaluate((selectors) => {
      for (const selector of selectors) {
        const list = Array.from(document.querySelectorAll(selector), (element) => {
          const link = element.querySelector("a.base-card__full-link, h2 a, a.title, a[href*='/jobs/view/'], a[href*='/job-listings/']");
          return {
            href: link?.getAttribute("href") ?? "",
            title: link?.textContent?.trim() || (element.querySelector("h2, h3, .jobTitle, .title")?.textContent ?? "").trim(),
            company: element.querySelector(".base-search-card__subtitle, .companyName, .comp-name, .companyInfo a")?.textContent ?? "",
            companyHref: element.querySelector(".base-search-card__subtitle a, [data-testid='company-name'], .companyInfo a, .comp-name a")?.getAttribute("href") ?? "",
            location: element.querySelector(".job-search-card__location, .companyLocation, .loc, .locWdth")?.textContent ?? "",
            posted: element.querySelector("time")?.getAttribute("datetime") ?? element.querySelector("[class*='posted'], .date")?.textContent ?? "",
            description: Array.from(element.querySelectorAll(".description, .job-description, [data-testid='jobDescriptionText']"), (part) => part.textContent ?? "").join(""),
            text: element.textContent ?? "",
            mailtos: Array.from(element.querySelectorAll("a[href^='mailto:']"), (anchor) => (anchor.getAttribute("href") ?? "").replace(/^mailto:/i, "")),
          };
        }).filter((item) => item.title && item.href);
        if (list.length) return list;
      }
      return [];
    }, cards);
    return found.map((item) => ({ card: { ...item, base } }));
  };

  return {
    source,
    extractJobs,
    async initialize() {
      session = await openSession();
    },
    async searchJobs(query) {
      const base = url(query);
      const { page } = await session.visit(base, { ready: cards.join(", ") });
      await session.loadMore(page, cards.join(", "));
      return extractJobs({ page, base });
    },
    normalizeJob(found) {
      if ("listing" in found) return found.listing;
      const { card } = found;
      const href = absoluteUrl(card.href, card.base);
      if (!href) return undefined;
      const website = companyWebsite(card.companyHref, card.base);
      const hrEmails = extractHrEmails(`${card.text} ${card.mailtos.join(" ")}`);
      const description = card.description.trim();
      return {
        title: card.title,
        company: card.company.trim() || "Company not listed",
        location: card.location.trim() || "Location not listed",
        url: canonicalJobUrl(href),
        source,
        postedAt: toPostedDate(card.posted),
        ...(description ? { description } : {}),
        ...(website ? { companyWebsite: website } : {}),
        ...(hrEmails.length ? { hrEmails } : {}),
      };
    },
    select(jobs, { freshness }) {
      // A reachable board with no readable cards is usually blocking us; say so instead of showing nothing.
      if (!jobs.length) throw new Error(`${boardNames[source]} did not return readable listings`);
      return keepFresh(jobs, freshness, "No listings for this search");
    },
    async close() {
      await session?.close();
    },
  };
}

const days = (freshness: SearchQuery["freshness"]) => freshness === "2days" ? "2" : "7";

export const indeedBoard = (openSession: OpenSession) => searchPageBoard({
  source: "indeed",
  url: ({ title, location, freshness }) => {
    const url = new URL("https://www.indeed.com/jobs");
    url.searchParams.set("q", title);
    if (location) url.searchParams.set("l", location);
    if (freshness !== "all") url.searchParams.set("fromage", days(freshness));
    return url.toString();
  },
  cards: [".job_seen_beacon", ".jobsearch-ResultsList > li"],
}, openSession);

export const naukriBoard = (openSession: OpenSession) => searchPageBoard({
  source: "naukri",
  url: ({ title, location, freshness }) => {
    const url = new URL("https://www.naukri.com/jobs");
    url.searchParams.set("k", title);
    if (location) url.searchParams.set("l", location);
    if (freshness !== "all") url.searchParams.set("jobAge", days(freshness));
    return url.toString();
  },
  cards: ["article.jobTuple", ".srp-jobtuple-wrapper"],
}, openSession);
