/** What a listing is, and the rules every source shares for its link, employer and addresses. Pure. */
import { htmlToText } from "./description";
import { toPostedDate } from "./filters";
import type { JobSource } from "./types";

export type JobListing = {
  title: string;
  company: string;
  location: string;
  url: string;
  source: JobSource;
  companyWebsite?: string;
  hrEmails?: string[];
  description?: string;
  /** YYYY-MM-DD, empty when the source does not say. */
  postedAt?: string;
};

/** LinkedIn job links carry tracking details that differ on every search; the same job keeps one address. */
export function canonicalJobUrl(value: string) {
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

export function absoluteUrl(href: string | null | undefined, base: string): string | undefined {
  if (!href) return undefined;
  try {
    const url = new URL(href, base);
    return url.protocol === "https:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

export function extractHrEmails(value: string): string[] {
  const decoded = value
    .replace(/&#64;|&#x40;/gi, "@")
    .replace(/\s*(?:\[at\]|\(at\)|\sat\s)\s*/gi, "@")
    .replace(/\s*(?:\[dot\]|\(dot\)|\sdot\s)\s*/gi, ".");
  const matches = decoded.match(/[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+/gi) ?? [];
  const roleMailbox = /^(?:hr|humanresources|careers?|jobs?|recruit(?:ment|er|ing)?|talent(?:acquisition)?|people|hiring|join(?:us)?|workwithus)(?:[._+-]|$)/i;
  return [...new Set(matches.map((email) => email.toLowerCase()).filter((email) => roleMailbox.test(email.split("@")[0])))];
}

const notEmployers = ["linkedin.com", "indeed.com", "naukri.com", "internshala.com", "shine.com", "remotive.com", "remoteok.com", "jobicy.com", "google.com", "facebook.com", "instagram.com", "youtube.com"];

export function companyWebsite(href: string | null | undefined, base: string): string | undefined {
  const value = absoluteUrl(href, base);
  if (!value) return undefined;
  try {
    const host = new URL(value).hostname.toLowerCase().replace(/^www\./, "");
    if (notEmployers.some((blocked) => host === blocked || host.endsWith(`.${blocked}`))) return undefined;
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

/** The listings a results page publishes as structured data (the text of its ld+json scripts). */
export function jsonLdListings(scripts: string[], source: JobSource, base: string): JobListing[] {
  return scripts.flatMap((script) => {
    try {
      const parsed = JSON.parse(script) as unknown;
      return Array.isArray(parsed) ? parsed.flatMap((part) => parseJsonLd(part, source, base)) : parseJsonLd(parsed, source, base);
    } catch {
      return [];
    }
  });
}
