import "server-only";

import * as cheerio from "cheerio";
import { htmlToText } from "./description";
import { fetchExtraSource, keepFresh, toPostedDate, type ExtraSource, type SourceResult } from "./sources";
import type { JobFreshness, JobSource } from "./types";

export type { JobSource };
const supportedSources: JobSource[] = ["linkedin", "internshala", "shine", "remotive", "remoteok", "jobicy", "indeed", "naukri"];

export function normalizeJobSources(sources: unknown): JobSource[] {
  if (!Array.isArray(sources)) return [...supportedSources];
  const validSources = [...new Set(sources.filter(
    (source): source is JobSource => typeof source === "string" && supportedSources.includes(source as JobSource),
  ))];
  return validSources.length ? validSources : [...supportedSources];
}

export type JobListing = {
  title: string;
  company: string;
  location: string;
  url: string;
  source: JobSource;
  companyWebsite?: string;
  hrEmails?: string[];
  description?: string;
  postedAt?: string;
};

export const boardNames: Record<JobSource, string> = {
  linkedin: "LinkedIn", internshala: "Internshala", shine: "Shine", remotive: "Remotive",
  remoteok: "Remote OK", jobicy: "Jobicy", indeed: "Indeed", naukri: "Naukri",
};

/** What one board gave: the number of listings kept, or why there are none. */
export type SourceReport = { source: JobSource; found: number; note?: string };

/** A board's failure in plain words. */
function describeFailure(source: JobSource, reason: unknown) {
  const name = boardNames[source];
  const message = reason instanceof Error ? reason.message : "Unable to load this job board";
  const status = Number(message.match(/HTTP (\d{3})/)?.[1]);
  if (status === 403) return `${name} blocks automated requests (HTTP 403)`;
  if (status === 429 || status === 999) return `${name} is limiting requests right now. Try again in a few minutes`;
  if (status) return `${name} returned HTTP ${status}`;
  if (/timeout|aborted/i.test(message)) return `${name} did not answer in time`;
  return message;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** LinkedIn job links carry tracking details that differ on every search; the same job keeps one address. */
function canonicalJobUrl(value: string) {
  try {
    const url = new URL(value);
    if (/(?:^|\.)linkedin\.com$/i.test(url.hostname) && url.pathname.startsWith("/jobs/view/")) {
      url.search = "";
      url.hash = "";
    }
    return url.toString();
  } catch {
    return value;
  }
}

type BoardSource = Exclude<JobSource, ExtraSource>;
const isBoard = (source: JobSource): source is BoardSource => source === "linkedin" || source === "indeed" || source === "naukri";

const sourceHosts: Record<BoardSource, string> = {
  linkedin: "www.linkedin.com",
  indeed: "www.indeed.com",
  naukri: "www.naukri.com",
};

function absoluteUrl(href: string | undefined, base: string): string | undefined {
  if (!href) return undefined;
  try {
    const url = new URL(href, base);
    return url.protocol === "https:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

function extractHrEmails(value: string): string[] {
  const decoded = value
    .replace(/&#64;|&#x40;/gi, "@")
    .replace(/\s*(?:\[at\]|\(at\)|\sat\s)\s*/gi, "@")
    .replace(/\s*(?:\[dot\]|\(dot\)|\sdot\s)\s*/gi, ".");
  const matches = decoded.match(/[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+/gi) ?? [];
  const roleMailbox = /^(?:hr|humanresources|careers?|jobs?|recruit(?:ment|er|ing)?|talent(?:acquisition)?|people|hiring|join(?:us)?|workwithus)(?:[._+-]|$)/i;
  return [...new Set(matches.map((email) => email.toLowerCase()).filter((email) => roleMailbox.test(email.split("@")[0])))];
}

function companyWebsite(href: string | undefined, base: string): string | undefined {
  const value = absoluteUrl(href, base);
  if (!value) return undefined;
  try {
    const host = new URL(value).hostname.toLowerCase().replace(/^www\./, "");
    if (["linkedin.com", "indeed.com", "naukri.com", "internshala.com", "shine.com", "remotive.com", "remoteok.com", "jobicy.com", "google.com", "facebook.com", "instagram.com", "youtube.com"].some((blocked) => host === blocked || host.endsWith(`.${blocked}`))) return undefined;
    return value;
  } catch {
    return undefined;
  }
}

function parseJsonLd(value: unknown, source: JobSource, base: string): JobListing[] {
  if (!value || typeof value !== "object") return [];
  const entry = value as Record<string, unknown>;
  const items = Array.isArray(entry.itemListElement) ? entry.itemListElement : [];
  return items.flatMap((item): JobListing[] => {
    const listItem = item as Record<string, unknown>;
    const job = (listItem.item ?? item) as Record<string, unknown>;
    if (typeof job.title !== "string") return [];
    const companyValue = job.hiringOrganization as Record<string, unknown> | undefined;
    const locationValue = job.jobLocation as Record<string, unknown> | undefined;
    const address = locationValue?.address as Record<string, unknown> | undefined;
    const url = absoluteUrl(typeof job.url === "string" ? job.url : undefined, base);
    const companyUrlValue = typeof companyValue?.url === "string"
      ? companyValue.url
      : Array.isArray(companyValue?.sameAs) ? companyValue.sameAs.find((value): value is string => typeof value === "string") : undefined;
    const website = companyWebsite(companyUrlValue, base);
    const hrEmails = extractHrEmails([companyValue?.email, job.description].filter((part): part is string => typeof part === "string").join(" "));
    const description = typeof job.description === "string" ? htmlToText(job.description) : "";
    return [{
      title: job.title,
      company: typeof companyValue?.name === "string" ? companyValue.name : "Company not listed",
      location: [address?.addressLocality, address?.addressRegion, address?.addressCountry]
        .filter((part): part is string => typeof part === "string").join(", ") || "Location not listed",
      url: url ?? base,
      source,
      postedAt: toPostedDate(typeof job.datePosted === "string" ? job.datePosted : undefined),
      ...(description ? { description } : {}),
      ...(website ? { companyWebsite: website } : {}),
      ...(hrEmails.length ? { hrEmails } : {}),
    }];
  });
}

function extractListings(html: string, source: BoardSource, base: string): JobListing[] {
  const $ = cheerio.load(html);
  const jsonLd = $("script[type='application/ld+json']").toArray().flatMap((script) => {
    try {
      const parsed = JSON.parse($(script).text()) as unknown;
      return Array.isArray(parsed) ? parsed.flatMap((part) => parseJsonLd(part, source, base)) : parseJsonLd(parsed, source, base);
    } catch {
      return [];
    }
  });
  if (jsonLd.length) return jsonLd;

  const selectors: Record<BoardSource, string[]> = {
    linkedin: [".base-card", ".jobs-search__results-list li"],
    indeed: [".job_seen_beacon", ".jobsearch-ResultsList > li"],
    naukri: ["article.jobTuple", ".srp-jobtuple-wrapper"],
  };
  const results: JobListing[] = [];
  for (const selector of selectors[source]) {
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
        source,
        postedAt: toPostedDate(card.find("time").attr("datetime") ?? card.find("[class*='posted'], .date").first().text()),
        description: card.find(".description, .job-description, [data-testid='jobDescriptionText']").text().trim() || undefined,
        ...(website ? { companyWebsite: website } : {}),
        ...(hrEmails.length ? { hrEmails } : {}),
      });
    });
    if (results.length) break;
  }
  return results;
}

async function scrapeSource(source: BoardSource, title: string, location: string, freshness: JobFreshness): Promise<SourceResult> {
  const host = sourceHosts[source];
  const url = new URL(`https://${host}/jobs/search`);
  if (source === "linkedin") {
    url.searchParams.set("keywords", title);
    if (location) url.searchParams.set("location", location);
  } else if (source === "indeed") {
    url.pathname = "/jobs";
    url.searchParams.set("q", title);
    if (location) url.searchParams.set("l", location);
  } else {
    url.pathname = "/jobs";
    url.searchParams.set("k", title);
    if (location) url.searchParams.set("l", location);
  }

  if (freshness !== "all") {
    const days = freshness === "2days" ? 2 : 7;
    if (source === "linkedin") url.searchParams.set("f_TPR", `r${days * 24 * 60 * 60}`);
    else if (source === "indeed") url.searchParams.set("fromage", String(days));
    else url.searchParams.set("jobAge", String(days));
  }

  const request = () => fetch(url, {
    headers: {
      "user-agent": "Mozilla/5.0 (compatible; ClockworkJobSearch/1.0; +https://example.com)",
      accept: "text/html,application/xhtml+xml",
      "accept-language": "en-US,en;q=0.9",
    },
    signal: AbortSignal.timeout(15_000),
  });
  let response = await request();
  // LinkedIn limits how often it may be asked; one patient retry usually gets through.
  if (response.status === 429 && source === "linkedin") {
    await sleep(6_000);
    response = await request();
  }
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const listed = extractListings(await response.text(), source, url.toString());
  // A reachable board with no readable cards is usually blocking us; say so instead of showing nothing.
  if (!listed.length && source !== "linkedin") throw new Error(`${boardNames[source]} did not return readable listings`);
  return keepFresh(listed, freshness, "No listings for this search");
}

const roleKey = (job: JobListing) => [job.title, job.company, job.location.split(",")[0]]
  .map((part) => part.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()).join("|");

export async function scrapeJobs(title: string, location: string, sources: JobSource[], freshness: JobFreshness) {
  const place = /^anywhere$/i.test(location) ? "" : location;
  const settled = await Promise.allSettled(sources.map((source): Promise<{ jobs: JobListing[]; note?: string }> => isBoard(source)
    ? scrapeSource(source, title, place, freshness)
    : fetchExtraSource(source, title, place, freshness)));

  const reports: SourceReport[] = settled.map((result, index) => result.status === "fulfilled"
    ? { source: sources[index], found: result.value.jobs.length, ...(result.value.note ? { note: result.value.note } : {}) }
    : { source: sources[index], found: 0, note: describeFailure(sources[index], result.reason) });
  const errors = settled.flatMap((result, index) => result.status === "rejected"
    ? [{ source: sources[index], message: describeFailure(sources[index], result.reason) }]
    : []);

  // The same opening listed on two boards is kept once, from the first board.
  const unique = new Map<string, JobListing>();
  const roles = new Set<string>();
  for (const job of settled.flatMap((result) => result.status === "fulfilled" ? result.value.jobs : [])) {
    const role = roleKey(job);
    if (unique.has(job.url) || (job.company !== "Company not listed" && roles.has(role))) continue;
    unique.set(job.url, job);
    roles.add(role);
  }
  return { jobs: [...unique.values()], errors, sources: reports };
}
