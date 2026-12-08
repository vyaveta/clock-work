"use server";

import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { FeedError, feedErrorMessage, fetchFeed } from "./feed";

export type FeedPreview =
    | {
        ok: true;
        /** The address that answered, after redirects. */
        url: string;
        title: string;
        format: "rss" | "rdf" | "atom" | "json";
        count: number;
        /** Up to five articles, newest first. */
        items: { title: string; link: string | null; published: string | null }[];
    }
    | { ok: false; error: string; suggestions: { url: string; title: string }[] };

const time = (value: string | null) => (value ? Date.parse(value) : Number.NEGATIVE_INFINITY);

/** Reads a feed for the settings dialogs, through the same SSRF-safe fetch the nodes use. */
export async function previewFeed(address: string): Promise<FeedPreview> {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) return { ok: false, error: "Sign in again.", suggestions: [] };
    try {
        // No discovery: a web page address comes back with the feeds it links to, for the user to pick.
        const result = await fetchFeed(String(address).trim(), { discover: false });
        if (result.status !== "ok") return { ok: false, error: "The feed sent no articles.", suggestions: [] };
        const items = [...result.feed.items]
            .sort((a, b) => time(b.published ?? b.updated) - time(a.published ?? a.updated))
            .slice(0, 5)
            .map((item) => ({ title: item.title, link: item.link, published: item.published ?? item.updated }));
        return { ok: true, url: result.url, title: result.feed.info.title, format: result.feed.info.format, count: result.feed.items.length, items };
    } catch (error) {
        return {
            ok: false,
            error: feedErrorMessage(error),
            suggestions: error instanceof FeedError ? error.suggestions.map((feed) => ({ url: feed.url, title: feed.title })) : [],
        };
    }
}
