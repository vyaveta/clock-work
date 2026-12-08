import "server-only";

import { cacheHints, decodeText, headerValue, safeFetch, SafeFetchError, UnsafeUrlError } from "@/lib/safe-fetch";
import { parseFeed, type DiscoveredFeed, type ParsedFeed } from "./parse";

const FEED_ACCEPT = "application/rss+xml, application/atom+xml, application/feed+json, application/rdf+xml;q=0.9, application/xml;q=0.9, text/xml;q=0.9, application/json;q=0.8, text/html;q=0.5, */*;q=0.1";

/** The address answered, but not with a feed. `suggestions` are feeds a web page links to. */
export class FeedError extends Error {
    readonly suggestions: DiscoveredFeed[];
    constructor(message: string, suggestions: DiscoveredFeed[] = []) {
        super(message);
        this.name = "FeedError";
        this.suggestions = suggestions;
    }
}

export type FeedFetch =
    | {
        status: "ok";
        /** The feed's own address (after redirects, or the feed found on a web page). */
        url: string;
        feed: ParsedFeed;
        cache: ReturnType<typeof cacheHints>;
        /** Set when `url` was found on the web page that was asked for. */
        discoveredFrom?: string;
    }
    | { status: "not-modified"; url: string; cache: ReturnType<typeof cacheHints> };

/**
 * Fetches and parses a feed. Pass the ETag and Last-Modified from the last read to get
 * "not-modified" back when nothing changed. A web page address is followed to the first
 * feed it links to, unless `discover` is false.
 */
export async function fetchFeed(address: string, options: { etag?: string; lastModified?: string; discover?: boolean } = {}): Promise<FeedFetch> {
    const response = await safeFetch(address, {
        headers: { accept: FEED_ACCEPT, "if-none-match": options.etag, "if-modified-since": options.lastModified },
    });
    const cache = cacheHints(response.headers);
    if (response.status === 304) return { status: "not-modified", url: response.url, cache };

    const parsed = parseFeed(decodeText(response.body, headerValue(response.headers, "content-type")), response.url, response.contentType);
    if (parsed.kind === "feed") return { status: "ok", url: response.url, feed: parsed.feed, cache };
    if (parsed.kind === "html") {
        if (options.discover !== false && parsed.feeds.length) {
            const found = await fetchFeed(parsed.feeds[0].url, { discover: false });
            return found.status === "ok" ? { ...found, discoveredFrom: response.url } : found;
        }
        throw new FeedError(
            parsed.feeds.length ? "This is a web page, not a feed. Use one of the feeds it links to." : "This is a web page without a feed. Look for an RSS or Atom link on the site.",
            parsed.feeds,
        );
    }
    throw new FeedError(parsed.reason);
}

/** Worth trying again later: timeouts, rate limits, server errors. */
export const isTransientFeedError = (error: unknown) => error instanceof SafeFetchError && error.transient;

/** Never worth retrying: blocked addresses, missing feeds, pages that are not feeds. */
export const isPermanentFeedError = (error: unknown) =>
    error instanceof UnsafeUrlError || error instanceof FeedError || (error instanceof SafeFetchError && !error.transient);

export const feedErrorMessage = (error: unknown) => (error instanceof Error && error.message ? error.message : "Could not read the feed.");
