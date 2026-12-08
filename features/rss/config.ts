/* Settings and shapes shared by the RSS nodes, their dialogs and the server. Safe to import anywhere. */

export const MAX_FEEDS = 10;
export const MAX_READ_ITEMS = 100;
/** Most workflow runs one trigger check may start; the rest wait for the next check. */
export const MAX_RUNS_PER_CHECK = 10;

/** One article, the same shape in RSS Read and RSS Trigger. */
export type FeedArticle = {
    title: string;
    link: string | null;
    /** The feed's own id for the article (RSS guid, Atom id), when it has one. */
    guid: string | null;
    /** ISO dates. */
    published: string | null;
    updated: string | null;
    author: string | null;
    /** Plain text, up to 1,000 characters. */
    summary: string;
    /** The article as plain text, when the feed includes it. */
    content: string;
    /** The article as HTML, without scripts. */
    html: string;
    categories: string[];
    image: string | null;
    enclosure: { url: string; type: string | null; length: number | null } | null;
    feed: { title: string; url: string };
};

export type FeedInfo = {
    title: string;
    /** The address that was read, after redirects. */
    url: string;
    /** The site the feed belongs to. */
    link: string | null;
    description: string;
    image: string | null;
    language: string | null;
    format: "rss" | "rdf" | "atom" | "json";
};

export type RssReadData = {
    /** One address per line; {{variables}} are allowed. */
    feedUrls: string;
    maxItems: number;
    maxAge: RssMaxAge;
    variableName: string;
};

export type RssTriggerData = {
    /** One address per line. */
    feedUrls: string;
    /** Minutes between checks. */
    interval: number;
    variableName: string;
};

export const RSS_MAX_AGES = [
    { value: "any", label: "Any age", ms: 0 },
    { value: "1d", label: "Last 24 hours", ms: 86_400_000 },
    { value: "3d", label: "Last 3 days", ms: 3 * 86_400_000 },
    { value: "7d", label: "Last 7 days", ms: 7 * 86_400_000 },
    { value: "30d", label: "Last 30 days", ms: 30 * 86_400_000 },
] as const;
export type RssMaxAge = (typeof RSS_MAX_AGES)[number]["value"];

export const RSS_INTERVALS = [
    { value: 15, label: "15 minutes" },
    { value: 30, label: "30 minutes" },
    { value: 60, label: "1 hour" },
    { value: 120, label: "2 hours" },
    { value: 360, label: "6 hours" },
    { value: 720, label: "12 hours" },
    { value: 1440, label: "24 hours" },
] as const;
export const DEFAULT_RSS_INTERVAL = 30;

export const toRssInterval = (value: unknown) =>
    RSS_INTERVALS.some((interval) => interval.value === Number(value)) ? Number(value) : DEFAULT_RSS_INTERVAL;

/** Rough number of checks a trigger makes in a 30-day month. */
export const checksPerMonth = (minutes: number) => Math.round((30 * 24 * 60) / minutes);

/**
 * The addresses in a feeds field, without repeats: one per line, though any space separates
 * them (except inside a {{variable}}), and a comma right after an address is dropped.
 */
export function parseFeedUrls(text: string | undefined | null) {
    const seen = new Set<string>();
    const urls: string[] = [];
    const guarded = (text ?? "").replace(/\{\{[^}]*\}\}/g, (token) => token.replace(/\s/g, "\u0000"));
    for (const part of guarded.split(/\s+/)) {
        const url = part.replace(/\u0000/g, " ").replace(/^,+|,+$/g, "");
        if (url && !seen.has(url)) {
            seen.add(url);
            urls.push(url);
        }
    }
    return urls;
}

const TOKEN = /\{\{[^}]+\}\}/;

/** A problem with one address as typed, or null. Variables are checked when the workflow runs. */
export function feedUrlProblem(value: string, allowVariables: boolean): string | null {
    if (TOKEN.test(value)) return allowVariables ? null : `${value} uses a variable. A trigger has no earlier steps to fill it in.`;
    try {
        const url = new URL(value);
        if (url.protocol !== "http:" && url.protocol !== "https:") return `${value} is not an http or https address.`;
        return null;
    } catch {
        return `${value} is not a full web address. Start it with https://`;
    }
}

const isVariable = (value: unknown) => typeof value === "string" && /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(value);

export const toRssReadData = (data?: Partial<RssReadData> | Record<string, unknown>): RssReadData => {
    const maxItems = Math.round(Number(data?.maxItems));
    return {
        feedUrls: typeof data?.feedUrls === "string" ? data.feedUrls : "",
        maxItems: Number.isFinite(maxItems) && maxItems >= 1 ? Math.min(maxItems, MAX_READ_ITEMS) : 10,
        maxAge: RSS_MAX_AGES.some((age) => age.value === data?.maxAge) ? data?.maxAge as RssMaxAge : "any",
        variableName: isVariable(data?.variableName) ? data?.variableName as string : "rss",
    };
};

export const toRssTriggerData = (data?: Partial<RssTriggerData> | Record<string, unknown>): RssTriggerData => ({
    feedUrls: typeof data?.feedUrls === "string" ? data.feedUrls : "",
    interval: toRssInterval(data?.interval),
    variableName: isVariable(data?.variableName) ? data?.variableName as string : "article",
});

/** "example.com/feed" from an address, for node cards and lists. */
export function shortUrl(value: string) {
    try {
        const url = new URL(value);
        const path = url.pathname === "/" ? "" : url.pathname.replace(/\/$/, "");
        // host keeps a non-default port, so localhost:3000 is not shown as localhost.
        return `${url.host.replace(/^www\./, "")}${path}`;
    } catch {
        return value;
    }
}

/** "example.com/feed", or "example.com/feed +2 more" for several feeds; "" for none. */
export function describeFeeds(text: string | undefined | null) {
    const urls = parseFeedUrls(text);
    return urls.length ? `${shortUrl(urls[0])}${urls.length > 1 ? ` +${urls.length - 1} more` : ""}` : "";
}

/** Article fields later steps can use, for the dialogs' "Later steps can use" lists. */
export const ARTICLE_FIELDS: [path: string, description: string][] = [
    ["title", "Title"],
    ["link", "Link to the article"],
    ["summary", "Short plain-text summary"],
    ["content", "Full text, when the feed includes it"],
    ["published", "Publish date (ISO)"],
    ["author", "Author"],
    ["image", "Image link"],
    ["html", "The article as HTML"],
    ["categories", "Categories"],
    ["feed.title", "Name of the feed"],
];
