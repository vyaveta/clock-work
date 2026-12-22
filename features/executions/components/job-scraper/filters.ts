/** Which listings count: how old they are, whether the title fits and whether the place does. Pure. */
import type { JobListing } from "./listing";
import type { JobFreshness } from "./types";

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

export const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
export const freshnessLabel = (freshness: JobFreshness) => freshness === "2days" ? "the past 2 days" : "the past week";

/** Keeps the fresh listings, and says why none are left when that happens. */
export function keepFresh(listed: JobListing[], freshness: JobFreshness, emptyNote: string, limit = 60): { jobs: JobListing[]; note?: string } {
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
export const inPlace = (jobLocation: string, wanted: string) => {
  if (!wanted || /^remote$/i.test(wanted)) return !wanted || /remote|work from home/i.test(jobLocation);
  return placeNames(wanted).some((name) => jobLocation.toLowerCase().includes(name)) || /work from home/i.test(jobLocation);
};
/** Remote boards list the countries or regions allowed to apply. */
export const remoteAllows = (region: string, wanted: string) =>
  !wanted || /^remote$/i.test(wanted) || !region || /worldwide|anywhere|global/i.test(region)
  || placeNames(wanted).some((name) => region.toLowerCase().includes(name))
  || (/india|bangalore|bengaluru|mumbai|delhi|pune|hyderabad|chennai|kochi|kerala|gurgaon|gurugram|noida|kolkata/i.test(wanted) && /india|asia|apac/i.test(region));

export const slug = (value: string) => words(value).join("-");
export const clean = (value: string) => value.replace(/\s+/g, " ").trim();
