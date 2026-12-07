/**
 * Full job descriptions as plain text: from a board's own results, or from the listing's page where the
 * site's robots.txt allows automated visits. LinkedIn's does not, so its listings keep only what the search shows.
 */
import * as cheerio from "cheerio";
import type { JobSource } from "./types";

const userAgent = "Mozilla/5.0 (compatible; ClockworkJobSearch/1.0)";
// The name a robots.txt file would use for this app. No site has a group for it, so the rules for every crawler apply.
const robotsAgent = "clockworkjobsearch";
// Postings rarely pass 10,000 characters, and a Google Sheets cell holds at most 50,000.
const maxLength = 12_000;

type DomNode = { type?: string; name?: string; data?: string; children?: DomNode[] };

const paragraphTags = new Set(["p", "ul", "ol", "table", "blockquote", "pre", "h1", "h2", "h3", "h4", "h5", "h6", "section", "article"]);
const lineTags = new Set(["li", "div", "tr", "dt", "dd", "header", "footer"]);

const tidy = (text: string) => text
  .replace(/\r\n?/g, "\n")
  .split("\n")
  .map((line) => line.replace(/[ \t ]+/g, " ").trim())
  .join("\n")
  .replace(/\n{3,}/g, "\n\n")
  .trim()
  .slice(0, maxLength);

/** Plain text of a description, with paragraphs and list items kept on their own lines. */
export function htmlToText(value: string) {
  let html = value;
  // Some boards send the markup escaped, as &lt;p&gt;.
  if (!/<[a-z!/]/i.test(html) && /&lt;\/?[a-z]/i.test(html)) html = cheerio.load(html).text();
  const $ = cheerio.load(html);
  if (!/<[a-z!/]/i.test(html)) return tidy($.text());

  let text = "";
  let breaks = 0;
  let bullet = false;
  const write = (data: string) => {
    let value = data.replace(/\s+/g, " ");
    if (breaks || bullet || !text) value = value.trimStart();
    if (!value) return;
    if (text) text += "\n".repeat(breaks);
    text += bullet ? `• ${value}` : value;
    breaks = 0;
    bullet = false;
  };
  const walk = (node: DomNode) => {
    if (node.type === "text") return write(node.data ?? "");
    // Scripts, styles and comments are not part of the text.
    if (node.type !== "tag") return;
    const name = node.name?.toLowerCase() ?? "";
    if (name === "br") {
      breaks = Math.min(2, breaks + 1);
      return;
    }
    const gap = paragraphTags.has(name) ? 2 : lineTags.has(name) ? 1 : 0;
    breaks = Math.max(breaks, gap);
    if (name === "li") bullet = true;
    node.children?.forEach(walk);
    breaks = Math.max(breaks, gap);
  };
  for (const body of $("body").toArray()) (body as unknown as DomNode).children?.forEach(walk);
  return tidy(text);
}

const isPosting = (entry: unknown) => {
  const type = (entry as { "@type"?: unknown } | null)?.["@type"];
  return type === "JobPosting" || (Array.isArray(type) && type.includes("JobPosting"));
};

/** The description on a listing's page: the structured data boards publish for search engines, else their own markup. */
export function readJobPageDescription(html: string) {
  const $ = cheerio.load(html);
  for (const script of $("script[type='application/ld+json']").toArray()) {
    try {
      const parsed: unknown = JSON.parse($(script).text());
      for (const entry of [(parsed as { "@graph"?: unknown } | null)?.["@graph"] ?? parsed].flat()) {
        const description = (entry as { description?: unknown } | null)?.description;
        if (!isPosting(entry) || typeof description !== "string") continue;
        const text = htmlToText(description);
        if (text.length >= 40) return text;
      }
    } catch {
      // Ignore malformed structured data.
    }
  }
  // Internshala, Indeed, LinkedIn and Naukri markup, for pages without structured data.
  const markup = $(".internship_details, #jobDescriptionText, .show-more-less-html__markup, [class*='dang-inner-html']").first();
  const text = markup.length ? htmlToText(markup.html() ?? "") : "";
  return text.length >= 40 ? text : undefined;
}

type Rule = { allow: boolean; path: string };

/** The rules a robots.txt file sets for this app: the groups that name it, else the groups for every crawler. */
export function robotsRules(file: string): Rule[] {
  const groups: Array<{ agents: string[]; rules: Rule[]; closed: boolean }> = [];
  let current: (typeof groups)[number] | undefined;
  for (const raw of file.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    const separator = line.indexOf(":");
    if (separator < 0) continue;
    const key = line.slice(0, separator).trim().toLowerCase();
    const value = line.slice(separator + 1).trim();
    if (key === "user-agent") {
      // User-agent lines in a row share the rules that follow them.
      if (!current || current.closed) groups.push(current = { agents: [], rules: [], closed: false });
      current.agents.push(value.toLowerCase());
    } else if (current && (key === "allow" || key === "disallow" || key === "crawl-delay")) {
      current.closed = true;
      if (key !== "crawl-delay" && value) current.rules.push({ allow: key === "allow", path: value });
    }
  }
  const own = groups.filter((group) => group.agents.includes(robotsAgent));
  return (own.length ? own : groups.filter((group) => group.agents.includes("*"))).flatMap((group) => group.rules);
}

/** A robots.txt path: a prefix, where * stands for any characters and a final $ for the end. */
function matchesPattern(pattern: string, path: string) {
  const anchored = pattern.endsWith("$");
  const pieces = (anchored ? pattern.slice(0, -1) : pattern).split("*");
  if (!path.startsWith(pieces[0])) return false;
  let position = pieces[0].length;
  for (let index = 1; index < pieces.length; index += 1) {
    const piece = pieces[index];
    if (anchored && index === pieces.length - 1) return path.length - piece.length >= position && path.endsWith(piece);
    const found = path.indexOf(piece, position);
    if (found < 0) return false;
    position = found + piece.length;
  }
  return !anchored || position === path.length;
}

/** Whether the rules let this app open a path. The most specific rule wins, and Allow wins a tie. */
export function robotsAllow(rules: Rule[], path: string) {
  let best: Rule | undefined;
  for (const rule of rules) {
    if (!matchesPattern(rule.path, path)) continue;
    if (!best || rule.path.length > best.path.length || (rule.path.length === best.path.length && rule.allow)) best = rule;
  }
  return best?.allow ?? true;
}

const robotsCache = new Map<string, { expires: number; rules: Promise<Rule[]> }>();

/** A site's robots.txt rules. A missing file allows everything; one that cannot be read allows nothing for now. */
function rulesFor(origin: string, fetcher: typeof fetch) {
  const cached = robotsCache.get(origin);
  if (cached && cached.expires > Date.now()) return cached.rules;
  const entry = { expires: Date.now() + 6 * 60 * 60_000, rules: Promise.resolve<Rule[]>([]) };
  entry.rules = (async () => {
    try {
      const response = await fetcher(`${origin}/robots.txt`, { headers: { "user-agent": userAgent }, signal: AbortSignal.timeout(10_000) });
      if (response.status >= 400 && response.status < 500) return [];
      if (response.ok) return robotsRules(await response.text());
    } catch {
      // Treated like a server error below.
    }
    // Try again in a few minutes rather than for the rest of the day.
    entry.expires = Date.now() + 5 * 60_000;
    return [{ allow: false, path: "/" }];
  })();
  robotsCache.set(origin, entry);
  return entry.rules;
}

// Boards whose listing pages hold the full description. Remote boards send it with their results.
const pageHosts: Partial<Record<JobSource, RegExp>> = {
  linkedin: /(?:^|\.)linkedin\.com$/i,
  internshala: /(?:^|\.)internshala\.com$/i,
  shine: /(?:^|\.)shine\.com$/i,
  indeed: /(?:^|\.)indeed\.com$/i,
  naukri: /(?:^|\.)naukri\.com$/i,
};

const listingPage = (job: { url: string; source: JobSource }) => {
  try {
    const url = new URL(job.url);
    return url.protocol === "https:" && pageHosts[job.source]?.test(url.hostname) ? url : undefined;
  } catch {
    return undefined;
  }
};

export type DescriptionPlan = {
  /** Listing pages to read, taking each board in turn. */
  queue: string[];
  /** Boards whose robots.txt does not allow reading their listing pages, and how many listings that leaves without one. */
  refused: Array<{ source: JobSource; count: number }>;
  /** Listings left for a later run because of the limit. */
  waiting: number;
};

/**
 * Picks the listing pages to read for jobs that have no description: only on sites that allow it, and
 * at most `limit`, taking boards in turn so each gets some when there are more.
 */
export async function planDescriptions(jobs: Array<{ url: string; source: JobSource }>, limit = 60, fetcher: typeof fetch = fetch): Promise<DescriptionPlan> {
  const bySource = new Map<JobSource, string[]>();
  const refused = new Map<JobSource, number>();
  for (const job of jobs) {
    const url = listingPage(job);
    if (!url) continue;
    if (!robotsAllow(await rulesFor(url.origin, fetcher), url.pathname + url.search)) {
      refused.set(job.source, (refused.get(job.source) ?? 0) + 1);
      continue;
    }
    // The link as listed, so the description finds its way back to the job.
    bySource.set(job.source, [...(bySource.get(job.source) ?? []), job.url]);
  }
  const lists = [...bySource.values()];
  const queue: string[] = [];
  for (let index = 0; queue.length < limit && lists.some((list) => index < list.length); index += 1) {
    for (const list of lists) if (index < list.length && queue.length < limit) queue.push(list[index]);
  }
  const allowed = lists.reduce((count, list) => count + list.length, 0);
  return { queue, refused: [...refused].map(([source, count]) => ({ source, count })), waiting: allowed - queue.length };
}

export type DescriptionBatch = {
  /** Description by listing link. */
  descriptions: Record<string, string>;
  /** Sites that refused or limited requests; later batches in the run leave them alone. */
  limited: string[];
};

const pause = 1_500;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Reads listing pages: sites side by side, but one page at a time on each with a pause between, stopping on a site that pushes back. */
export async function fetchDescriptions(urls: string[], skipHosts: string[] = [], fetcher: typeof fetch = fetch): Promise<DescriptionBatch> {
  const byHost = new Map<string, string[]>();
  for (const value of urls) {
    const host = new URL(value).hostname;
    if (!skipHosts.includes(host)) byHost.set(host, [...(byHost.get(host) ?? []), value]);
  }
  const descriptions: Record<string, string> = {};
  const limited: string[] = [];
  await Promise.all([...byHost].map(async ([host, pages]) => {
    for (const [index, page] of pages.entries()) {
      if (index > 0) await sleep(pause);
      try {
        const response = await fetcher(page, {
          headers: { "user-agent": userAgent, accept: "text/html,application/xhtml+xml", "accept-language": "en-US,en;q=0.9" },
          signal: AbortSignal.timeout(15_000),
        });
        if ([403, 429, 999].includes(response.status)) {
          await response.body?.cancel();
          limited.push(host);
          return;
        }
        // A listing that moved to another site, or to a sign-in page, has no description to read.
        if (!response.ok || new URL(response.url || page).hostname !== host) {
          await response.body?.cancel();
          continue;
        }
        const text = readJobPageDescription(await response.text());
        if (text) descriptions[page] = text;
      } catch {
        // A page that does not load is skipped; a later run tries again.
      }
    }
  }));
  return { descriptions, limited };
}
