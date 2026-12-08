import "server-only";

import { createHash } from "node:crypto";

/** What a trigger remembers about one of its feeds, stored in rss_trigger_state.feeds. */
export type FeedState = {
    /** The address as typed in the node. */
    url: string;
    /** The feed found on the web page at `url`, fetched directly from then on. */
    resolved?: string;
    title?: string;
    /** Validators for conditional requests: an unchanged feed answers 304. */
    etag?: string;
    lastModified?: string;
    /** Not fetched again before this time (ms): cache headers, Retry-After or backoff after errors. */
    notBefore?: number;
    /** First successful read (ms). Articles already in the feed then never start runs. */
    baselineAt?: number;
    /** The newest article in the last read: the last-seen guid, with its title for the dialog. */
    newest?: { guid: string | null; title: string; link: string | null; published: string | null };
    checkedAt?: number;
    error?: string;
    failures?: number;
    prunedAt?: number;
};

export type FeedStates = Record<string, FeedState>;

export const MINUTE = 60_000;

/** Short stable id for a feed address; also part of its seen-articles scope. */
export const feedKey = (url: string) => createHash("sha256").update(url).digest("hex").slice(0, 16);

export const seenScope = (nodeId: string, key: string) => `${nodeId}:${key}`;

/**
 * The event for a trigger's check at `slot` (ms). Inngest delivers it at that time, and its id
 * makes a resend of the same check a no-op.
 */
export const checkEvent = (nodeId: string, slot: number) => ({
    name: "rss/check.due",
    id: `rss-check-${nodeId}-${slot}`,
    ts: slot,
    data: { nodeId, slot },
});
