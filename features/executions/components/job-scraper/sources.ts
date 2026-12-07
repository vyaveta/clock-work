/** Sources beyond the original three. Pure parsing, so it can be tested without the app. */
import * as cheerio from "cheerio";
import { htmlToText } from "./description";
import type { JobFreshness, JobSource } from "./types";

export type SourceJob = {
  title: string;
  company: string;
  location: string;
  url: string;
  source: JobSource;
  description?: string;
  /** YYYY-MM-DD, empty when the source does not say. */
  postedAt?: string;
};

export type ExtraSource = "internshala" | "shine" | "remotive" | "remoteok" | "jobicy";

/** Listings from one board, and why there are none when the list is empty. */
export type SourceResult = { jobs: SourceJob[]; note?: string };

const day = 24 * 60 * 60 * 1000;
const isoDay = (time: number) => new Date(time).toISOString().slice(0, 10);

/** Turns "2026-12-01T10:00:00", "3 days ago" or "Today" into YYYY-MM-DD. */
export function toPostedDate(value: string | undefined, now = Date.now()): string | undefined {
  const text = value?.trim().toLowerCase();
  if (!text) return undefined;
  const exact = text.match(/^\d{4}-\d{2}-\d{2}/);
  if (exact) return exact[0];
  if (/today|just now|few|hour|minute/.test(text) && !/day|week|month/.test(text.replace("today", ""))) return isoDay(now);
  if (text.includes("yesterday")) return isoDay(now - day);
  const relative = text.match(/(\d+|a|an)\+?\s*(day|week|month)/);
  if (!relative) return undefined;
  const count = Number(relative[1]) || 1;
  return isoDay(now - count * day * (relative[2] === "day" ? 1 : relative[2] === "week" ? 7 : 30));
}

export function isFresh(postedAt: string | undefined, freshness: JobFreshness, now = Date.now()) {
  if (freshness === "all" || !postedAt) return true;
  return postedAt >= isoDay(now - (freshness === "2days" ? 2 : 7) * day);
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
export const freshnessLabel = (freshness: JobFreshness) => freshness === "2days" ? "the past 2 days" : "the past week";

/** Keeps the fresh listings, and says why none are left when that happens. */
export function keepFresh(listed: SourceJob[], freshness: JobFreshness, emptyNote: string, limit = 60): SourceResult {
  const jobs = listed.filter((job) => isFresh(job.postedAt, freshness)).slice(0, limit);
  if (jobs.length) return { jobs };
  return { jobs, note: listed.length ? `${plural(listed.length, "listing")}, none from ${freshnessLabel(freshness)}` : emptyNote };
}

const words = (value: string) => value.toLowerCase().split(/[^a-z0-9+#]+/).filter(Boolean);
// Words that describe seniority or the kind of role rather than the speciality.
const genericWords = new Set(["developer", "engineer", "programmer", "stack", "full", "software", "web", "senior", "junior", "sr", "jr", "lead"]);
const roleWord = /developer|engineer|programmer/;
const related: Record<string, string[]> = {
  mern: ["react", "node", "full stack", "fullstack", "full-stack", "javascript"],
  mean: ["angular", "node", "full stack", "fullstack", "full-stack", "javascript"],
};

// "developer" also matches "development", and "engineer" "engineering".
const stem = (word: string) => word.length > 6 ? word.replace(/(?:ment|ers?|ing)$/, "") : word;

/**
 * Every word matches, or the title names the speciality ("MERN Stack Intern" for "MERN Stack Developer"),
 * or (for developer roles) it names a close technology.
 */
export const matchesTitle = (jobTitle: string, wanted: string) => {
  const have = words(jobTitle);
  const need = words(wanted);
  const has = (word: string) => have.some((candidate) => candidate.startsWith(stem(word)));
  if (need.every(has)) return true;
  const speciality = need.filter((word) => !genericWords.has(word));
  if (speciality.length && speciality.every(has)) return true;
  if (!need.some((word) => roleWord.test(word)) || !roleWord.test(jobTitle.toLowerCase())) return false;
  return speciality.some((word) => has(word) || related[word]?.some((term) => jobTitle.toLowerCase().includes(term)));
};

const cityAliases = [["bangalore", "bengaluru"], ["gurgaon", "gurugram"], ["mumbai", "bombay"], ["chennai", "madras"], ["kochi", "cochin"]];
const placeNames = (location: string) => {
  const city = location.split(",")[0].trim().toLowerCase();
  return cityAliases.find((names) => names.includes(city)) ?? [city];
};
const inPlace = (jobLocation: string, wanted: string) => {
  if (!wanted || /^remote$/i.test(wanted)) return !wanted || /remote|work from home/i.test(jobLocation);
  return placeNames(wanted).some((name) => jobLocation.toLowerCase().includes(name)) || /work from home/i.test(jobLocation);
};
/** Remote boards list the countries or regions allowed to apply. */
const remoteAllows = (region: string, wanted: string) =>
  !wanted || /^remote$/i.test(wanted) || !region || /worldwide|anywhere|global/i.test(region)
  || placeNames(wanted).some((name) => region.toLowerCase().includes(name))
  || (/india|bangalore|bengaluru|mumbai|delhi|pune|hyderabad|chennai|kochi|kerala|gurgaon|gurugram|noida|kolkata/i.test(wanted) && /india|asia|apac/i.test(region));

const slug = (value: string) => words(value).join("-");
const clean = (value: string) => value.replace(/\s+/g, " ").trim();

export function parseInternshala(html: string): SourceJob[] {
  const $ = cheerio.load(html);
  return $(".individual_internship[id^=individual_internship]").toArray().flatMap((element) => {
    const card = $(element);
    const link = card.find(".job-title-href").first();
    const href = link.attr("href");
    const title = clean(link.text());
    if (!href || !title) return [];
    return [{
      title: card.attr("employment_type") === "internship" ? `${title} (Internship)` : title,
      company: clean(card.find(".company-name").first().text()) || "Company not listed",
      location: clean(card.find(".locations").first().text()) || "Location not listed",
      url: new URL(href, "https://internshala.com").toString(),
      source: "internshala" as const,
      // The card only has a teaser; the full description comes from the listing's page.
      postedAt: toPostedDate(card.find(".status-info, .status-success, .status-inactive").first().text()),
    }];
  });
}

export function parseShine(html: string): SourceJob[] {
  const $ = cheerio.load(html);
  return $("article[class*='result-card_card']").toArray().flatMap((element) => {
    const card = $(element);
    const link = card.find("a[class*='result-card_hit']").first();
    const href = link.attr("href");
    const title = clean(link.text());
    if (!href || !title) return [];
    const url = new URL(href, "https://www.shine.com");
    url.search = "";
    return [{
      title,
      company: clean(card.find("[class*='result-card_company']").first().text()) || "Company not listed",
      location: clean(card.find("[class*='result-card_meta-text']").last().text()) || "Location not listed",
      url: url.toString(),
      source: "shine" as const,
      postedAt: toPostedDate(card.find("[class*='result-card_posted']").first().text()),
    }];
  });
}

type ApiJob = Record<string, unknown>;
const text = (value: unknown) => typeof value === "string" ? clean(value) : "";

function fromApi(source: JobSource, items: ApiJob[], keys: { title: string; company: string; region: string; date: string }, title: string, location: string, freshness: JobFreshness): SourceResult {
  let matching = 0;
  const jobs = items.flatMap((item): SourceJob[] => {
    const jobTitle = text(item[keys.title]);
    const url = text(item.url);
    const region = text(item[keys.region]);
    if (!jobTitle || !url.startsWith("https://") || !matchesTitle(jobTitle, title)) return [];
    matching += 1;
    if (!remoteAllows(region, location)) return [];
    const description = item.description ?? item.jobDescription;
    return [{
      title: jobTitle,
      company: text(item[keys.company]) || "Company not listed",
      location: region ? `Remote (${region})` : "Remote",
      url,
      source,
      // Remote boards send the description as HTML.
      description: typeof description === "string" ? htmlToText(description) || undefined : undefined,
      postedAt: toPostedDate(text(item[keys.date])),
    }];
  });
  const checked = items.filter((item) => text(item[keys.title])).length;
  return keepFresh(jobs, freshness, matching
    ? `${plural(matching, "matching remote job")}, none open to applicants in ${location}`
    : `No matching titles among the ${checked} newest remote jobs`);
}

async function get(url: string, fetcher: typeof fetch) {
  const response = await fetcher(url, {
    headers: { "user-agent": "Mozilla/5.0 (compatible; ClockworkJobSearch/1.0)", accept: "text/html,application/json", "accept-language": "en-US,en;q=0.9" },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.text();
}

/** Reads pages one after another; a later page failing does not discard earlier results. */
async function getPages(urls: string[], parse: (html: string) => SourceJob[], fetcher: typeof fetch) {
  const found = new Map<string, SourceJob>();
  for (const [index, url] of urls.entries()) {
    try {
      for (const job of parse(await get(url, fetcher))) found.set(job.url, job);
    } catch (error) {
      if (index === 0) throw error;
    }
  }
  return [...found.values()];
}

export async function fetchExtraSource(source: ExtraSource, title: string, location: string, freshness: JobFreshness, fetcher: typeof fetch = fetch): Promise<SourceResult> {
  // Both Indian sites cover the whole country, so "India" means no place filter.
  const city = /^(?:india|remote)?$/i.test(location) ? "" : slug(location.split(",")[0]);
  const wantedPlace = /^india$/i.test(location) ? "" : location;
  if (source === "internshala") {
    // Internshala's robots rules disallow query strings, so only path URLs are used.
    const place = city ? `in-${city}/` : "";
    const listed = await getPages(["jobs", "internships"].map((kind) => `https://internshala.com/${kind}/keywords-${slug(title)}/${place}`), parseInternshala, fetcher);
    const nearby = listed.filter((job) => inPlace(job.location, wantedPlace));
    return keepFresh(nearby, freshness, listed.length ? `${plural(listed.length, "listing")}, none in ${location}` : "No listings for this title");
  }
  if (source === "shine") {
    const base = `https://www.shine.com/job-search/${slug(title)}-jobs${city ? `-in-${city}` : ""}`;
    // Shine lists by relevance; with a date limit, newest first finds the recent ones.
    const sort = freshness === "all" ? "" : "?sort=1";
    const listed = await getPages([base, `${base}-2`, `${base}-3`].map((url) => `${url}${sort}`), parseShine, fetcher);
    // Shine's search is loose: newest first, it mixes in roles such as "Python Developer" for "MERN Stack Developer".
    const matching = listed.filter((job) => matchesTitle(job.title, title));
    return keepFresh(matching, freshness, listed.length ? `${plural(listed.length, "listing")}, none with a matching title` : "No listings for this title");
  }
  if (source === "remotive") {
    const body = JSON.parse(await get(`https://remotive.com/api/remote-jobs?search=${encodeURIComponent(title)}`, fetcher)) as { jobs?: ApiJob[] };
    return fromApi(source, body.jobs ?? [], { title: "title", company: "company_name", region: "candidate_required_location", date: "publication_date" }, title, location, freshness);
  }
  if (source === "remoteok") {
    const body = JSON.parse(await get("https://remoteok.com/api", fetcher)) as ApiJob[];
    return fromApi(source, body, { title: "position", company: "company", region: "location", date: "date" }, title, location, freshness);
  }
  const body = JSON.parse(await get("https://jobicy.com/api/v2/remote-jobs?count=100", fetcher)) as { jobs?: ApiJob[] };
  return fromApi(source, body.jobs ?? [], { title: "jobTitle", company: "companyName", region: "jobGeo", date: "pubDate" }, title, location, freshness);
}
