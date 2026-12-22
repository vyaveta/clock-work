/**
 * LinkedIn's public search page, read with a plain request in the app, as it always was. It does not use the
 * browser: LinkedIn's robots.txt does not allow automated visits (documentation/JOB_SCRAPER.md).
 */
import * as cheerio from "cheerio";
import { keepFresh, toPostedDate } from "../filters";
import { absoluteUrl, canonicalJobUrl, companyWebsite, extractHrEmails, jsonLdListings, type JobListing } from "../listing";
import type { JobBoard, SearchQuery } from "./types";

type Options = { fetcher?: typeof fetch; pause?: (ms: number) => Promise<unknown> };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function searchUrl({ title, location, freshness }: SearchQuery) {
  const url = new URL("https://www.linkedin.com/jobs/search");
  url.searchParams.set("keywords", title);
  if (location) url.searchParams.set("location", location);
  if (freshness !== "all") url.searchParams.set("f_TPR", `r${(freshness === "2days" ? 2 : 7) * 24 * 60 * 60}`);
  return url.toString();
}

export function linkedinBoard({ fetcher = fetch, pause = sleep }: Options = {}): JobBoard<JobListing, { html: string; base: string }> {
  const extractJobs = ({ html, base }: { html: string; base: string }): JobListing[] => {
    const $ = cheerio.load(html);
    const structured = jsonLdListings($("script[type='application/ld+json']").toArray().map((script) => $(script).text()), "linkedin", base);
    if (structured.length) return structured;

    const results: JobListing[] = [];
    for (const selector of [".base-card", ".jobs-search__results-list li"]) {
      $(selector).each((_, element) => {
        const card = $(element);
        const link = card.find("a.base-card__full-link, h2 a, a.title, a[href*='/jobs/view/'], a[href*='/job-listings/']").first();
        const title = link.text().trim() || card.find("h2, h3, .jobTitle, .title").first().text().trim();
        const href = absoluteUrl(link.attr("href"), base);
        if (!title || !href) return;
        const url = canonicalJobUrl(href);
        if (results.some((job) => job.url === url)) return;
        const companyLink = card.find(".base-search-card__subtitle a, [data-testid='company-name'], .companyInfo a, .comp-name a").first();
        const website = companyWebsite(companyLink.attr("href"), base);
        const hrEmails = extractHrEmails(`${card.text()} ${card.find("a[href^='mailto:']").map((__, emailLink) => $(emailLink).attr("href")?.replace(/^mailto:/i, "") ?? "").get().join(" ")}`);
        results.push({
          title,
          company: card.find(".base-search-card__subtitle, .companyName, .comp-name, .companyInfo a").first().text().trim() || "Company not listed",
          location: card.find(".job-search-card__location, .companyLocation, .loc, .locWdth").first().text().trim() || "Location not listed",
          url,
          source: "linkedin",
          postedAt: toPostedDate(card.find("time").attr("datetime") ?? card.find("[class*='posted'], .date").first().text()),
          description: card.find(".description, .job-description, [data-testid='jobDescriptionText']").text().trim() || undefined,
          ...(website ? { companyWebsite: website } : {}),
          ...(hrEmails.length ? { hrEmails } : {}),
        });
      });
      if (results.length) break;
    }
    return results;
  };

  return {
    source: "linkedin",
    extractJobs,
    async searchJobs(query) {
      const url = searchUrl(query);
      const request = () => fetcher(url, {
        headers: {
          "user-agent": "Mozilla/5.0 (compatible; ClockworkJobSearch/1.0; +https://example.com)",
          accept: "text/html,application/xhtml+xml",
          "accept-language": "en-US,en;q=0.9",
        },
        signal: AbortSignal.timeout(15_000),
      });
      let response = await request();
      // LinkedIn limits how often it may be asked; one patient retry usually gets through.
      if (response.status === 429) {
        await pause(6_000);
        response = await request();
      }
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return extractJobs({ html: await response.text(), base: url });
    },
    normalizeJob: (job) => job,
    select: (jobs, { freshness }) => keepFresh(jobs, freshness, "No listings for this search"),
  };
}
