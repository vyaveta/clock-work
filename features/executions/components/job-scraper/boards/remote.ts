/**
 * Remotive, Remote OK and Jobicy publish their listings as a JSON API meant for this, so no browser is needed.
 * Remotive asks that its jobs link back to it and name it, and are not submitted to other job sites.
 */
import { htmlToText } from "../description";
import { clean, keepFresh, matchesTitle, plural, remoteAllows, toPostedDate } from "../filters";
import type { InAppSource } from "../catalog";
import type { JobBoard, SearchQuery } from "./types";

type ApiJob = Record<string, unknown>;
type RemoteSource = Exclude<InAppSource, "linkedin">;
type RemoteApi = {
  source: RemoteSource;
  url: (query: SearchQuery) => string;
  items: (body: unknown) => ApiJob[];
  keys: { title: string; company: string; region: string; date: string };
};

export const remoteApis: Record<RemoteSource, RemoteApi> = {
  remotive: {
    source: "remotive",
    url: ({ title }) => `https://remotive.com/api/remote-jobs?search=${encodeURIComponent(title)}`,
    items: (body) => (body as { jobs?: ApiJob[] }).jobs ?? [],
    keys: { title: "title", company: "company_name", region: "candidate_required_location", date: "publication_date" },
  },
  remoteok: {
    source: "remoteok",
    url: () => "https://remoteok.com/api",
    items: (body) => body as ApiJob[],
    keys: { title: "position", company: "company", region: "location", date: "date" },
  },
  jobicy: {
    source: "jobicy",
    url: () => "https://jobicy.com/api/v2/remote-jobs?count=100",
    items: (body) => (body as { jobs?: ApiJob[] }).jobs ?? [],
    keys: { title: "jobTitle", company: "companyName", region: "jobGeo", date: "pubDate" },
  },
};

type Options = { fetcher?: typeof fetch; pause?: (ms: number) => Promise<unknown> };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const text = (value: unknown) => typeof value === "string" ? clean(value) : "";

/** A server or network failure is tried twice more, a second and then two later. A refusal is not. */
async function getText(url: string, fetcher: typeof fetch, pause: NonNullable<Options["pause"]>): Promise<string> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await fetcher(url, {
        headers: { "user-agent": "Mozilla/5.0 (compatible; ClockworkJobSearch/1.0)", accept: "text/html,application/json", "accept-language": "en-US,en;q=0.9" },
        signal: AbortSignal.timeout(20_000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.text();
    } catch (error) {
      const status = Number((error as Error).message.match(/^HTTP (\d{3})/)?.[1]);
      if (attempt === 3 || (status && status < 500)) throw error;
      await pause(1_000 * 2 ** (attempt - 1));
    }
  }
}

export function remoteBoard({ source, url, items, keys }: RemoteApi, { fetcher = fetch, pause = sleep }: Options = {}): JobBoard<ApiJob, unknown> {
  let checked = 0;
  let matching = 0;
  return {
    source,
    extractJobs: items,
    async searchJobs(query) {
      const listed = items(JSON.parse(await getText(url(query), fetcher, pause)));
      checked = listed.filter((item) => text(item[keys.title])).length;
      return listed;
    },
    normalizeJob(item, { title, location }) {
      const jobTitle = text(item[keys.title]);
      const link = text(item.url);
      const region = text(item[keys.region]);
      if (!jobTitle || !link.startsWith("https://") || !matchesTitle(jobTitle, title)) return undefined;
      matching += 1;
      if (!remoteAllows(region, location)) return undefined;
      const description = item.description ?? item.jobDescription;
      return {
        title: jobTitle,
        company: text(item[keys.company]) || "Company not listed",
        location: region ? `Remote (${region})` : "Remote",
        url: link,
        source,
        // Remote boards send the description as HTML.
        description: typeof description === "string" ? htmlToText(description) || undefined : undefined,
        postedAt: toPostedDate(text(item[keys.date])),
      };
    },
    select: (jobs, { location, freshness }) => keepFresh(jobs, freshness, matching
      ? `${plural(matching, "matching remote job")}, none open to applicants in ${location}`
      : `No matching titles among the ${checked} newest remote jobs`),
  };
}
