/** Sources beyond the original three. Pure parsing, so it can be tested without the app. */
import * as cheerio from "cheerio";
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

const words = (value: string) => value.toLowerCase().split(/[^a-z0-9+#]+/).filter(Boolean);
// Words that describe seniority or the kind of role rather than the speciality.
const genericWords = new Set(["developer", "engineer", "programmer", "stack", "full", "software", "web", "senior", "junior", "sr", "jr", "lead"]);
const roleWord = /developer|engineer|programmer/;
const related: Record<string, string[]> = {
  mern: ["react", "node", "full stack", "fullstack", "full-stack", "javascript"],
  mean: ["angular", "node", "full stack", "fullstack", "full-stack", "javascript"],
};

/** Every word matches, or (for developer roles) the title names the speciality or a close technology. */
export const matchesTitle = (jobTitle: string, wanted: string) => {
  const have = words(jobTitle);
  const need = words(wanted);
  const has = (word: string) => have.some((candidate) => candidate.startsWith(word));
  if (need.every(has)) return true;
  if (!need.some((word) => roleWord.test(word)) || !roleWord.test(jobTitle.toLowerCase())) return false;
  const speciality = need.filter((word) => !genericWords.has(word));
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
      description: clean(card.find(".about_job .text").first().text()) || undefined,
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

function fromApi(source: JobSource, items: ApiJob[], keys: { title: string; company: string; region: string; date: string }, title: string, location: string): SourceJob[] {
  return items.flatMap((item) => {
    const jobTitle = text(item[keys.title]);
    const url = text(item.url);
    const region = text(item[keys.region]);
    if (!jobTitle || !url.startsWith("https://") || !matchesTitle(jobTitle, title) || !remoteAllows(region, location)) return [];
    return [{
      title: jobTitle,
      company: text(item[keys.company]) || "Company not listed",
      location: region ? `Remote (${region})` : "Remote",
      url,
      source,
      description: text(item.description ?? item.jobDescription) || undefined,
      postedAt: toPostedDate(text(item[keys.date])),
    }];
  });
}

async function get(url: string, fetcher: typeof fetch) {
  const response = await fetcher(url, {
    headers: { "user-agent": "Mozilla/5.0 (compatible; ClockworkJobSearch/1.0)", accept: "text/html,application/json", "accept-language": "en-US,en;q=0.9" },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`${new URL(url).hostname} returned HTTP ${response.status}`);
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

export async function fetchExtraSource(source: ExtraSource, title: string, location: string, freshness: JobFreshness, fetcher: typeof fetch = fetch): Promise<SourceJob[]> {
  let jobs: SourceJob[];
  // Both Indian sites cover the whole country, so "India" means no place filter.
  const city = /^(?:india|remote)?$/i.test(location) ? "" : slug(location.split(",")[0]);
  const wantedPlace = /^india$/i.test(location) ? "" : location;
  if (source === "internshala") {
    // Internshala's robots rules disallow query strings, so only path URLs are used.
    const place = city ? `in-${city}/` : "";
    jobs = (await getPages(["jobs", "internships"].map((kind) => `https://internshala.com/${kind}/keywords-${slug(title)}/${place}`), parseInternshala, fetcher))
      .filter((job) => inPlace(job.location, wantedPlace));
  } else if (source === "shine") {
    const base = `https://www.shine.com/job-search/${slug(title)}-jobs${city ? `-in-${city}` : ""}`;
    jobs = await getPages([base, `${base}-2`, `${base}-3`], parseShine, fetcher);
  } else if (source === "remotive") {
    const body = JSON.parse(await get(`https://remotive.com/api/remote-jobs?search=${encodeURIComponent(title)}`, fetcher)) as { jobs?: ApiJob[] };
    jobs = fromApi(source, body.jobs ?? [], { title: "title", company: "company_name", region: "candidate_required_location", date: "publication_date" }, title, location);
  } else if (source === "remoteok") {
    const body = JSON.parse(await get("https://remoteok.com/api", fetcher)) as ApiJob[];
    jobs = fromApi(source, body, { title: "position", company: "company", region: "location", date: "date" }, title, location);
  } else {
    const body = JSON.parse(await get("https://jobicy.com/api/v2/remote-jobs?count=100", fetcher)) as { jobs?: ApiJob[] };
    jobs = fromApi(source, body.jobs ?? [], { title: "jobTitle", company: "companyName", region: "jobGeo", date: "pubDate" }, title, location);
  }
  return jobs.filter((job) => isFresh(job.postedAt, freshness)).slice(0, 60);
}
