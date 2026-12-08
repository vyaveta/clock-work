import "server-only";

import { createHash } from "node:crypto";
import { load, type CheerioAPI } from "cheerio";
import type { AnyNode, Element, Text } from "domhandler";
import { shortUrl, type FeedArticle, type FeedInfo } from "./config";

/* Reads RSS 2.0, RSS 1.0 (RDF), Atom and JSON Feed into one article shape. */

export const SUMMARY_MAX = 1_000;
export const CONTENT_MAX = 20_000;

export type ParsedItem = FeedArticle & {
    /** Main identity of the article: a hash of its guid, else its link, else its content. */
    key: string;
    /** Every identity it can be recognised by, so a feed that changes guids or links does not repeat articles. */
    keys: string[];
};
export type ParsedFeed = { info: Omit<FeedInfo, "url">; items: ParsedItem[] };
export type DiscoveredFeed = { url: string; title: string; type: string };
export type ParseResult =
    | { kind: "feed"; feed: ParsedFeed }
    | { kind: "html"; feeds: DiscoveredFeed[] }
    | { kind: "unknown"; reason: string };

type RawItem = Omit<ParsedItem, "key" | "keys">;

const hash = (value: string) => createHash("sha256").update(value).digest("hex").slice(0, 32);

// ---------- small helpers ----------

/** domhandler types node kinds as an enum; plain strings are simpler to compare. */
const kind = (node: AnyNode) => node.type as string;

const elements = (node: AnyNode | undefined): Element[] =>
    node && "children" in node ? node.children.filter((child): child is Element => kind(child) === "tag") : [];

const all = (node: AnyNode | undefined, ...names: string[]) => elements(node).filter((element) => names.includes(element.name.toLowerCase()));
const first = (node: AnyNode | undefined, ...names: string[]): Element | undefined => all(node, ...names)[0];

function textOf(node: AnyNode | undefined): string {
    if (!node) return "";
    if (kind(node) === "text") return (node as Text).data;
    if (kind(node) === "comment" || kind(node) === "directive") return "";
    return "children" in node ? node.children.map(textOf).join("") : "";
}

/** Attribute by name, ignoring case (isPermaLink vs ispermalink). */
function attr(element: Element | undefined, name: string) {
    if (!element) return "";
    const match = Object.keys(element.attribs).find((key) => key.toLowerCase() === name);
    return match ? element.attribs[match].trim() : "";
}

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();
const squash = (text: string) => text
    .replace(/\r\n?/g, "\n")
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
export const cut = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);
const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const unique = <T,>(values: T[]) => [...new Set(values)];

const looksLikeHtml = (text: string) => /<\/?[a-z][^>]*>|&(?:[a-z][a-z0-9]*|#\d+|#x[\da-f]+);/i.test(text);
/** One line of plain text from a title that may hold HTML or HTML entities. */
const plain = (text: string) => oneLine(looksLikeHtml(text) ? load(text, null, false).root().text() : text);

/** An absolute http(s) address, resolving relative ones against `base`. */
function webUrl(value: string | undefined | null, base: string): string | null {
    const text = value?.trim();
    if (!text) return null;
    try {
        const url = new URL(text, base);
        return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
    } catch {
        return null;
    }
}
const absoluteUrl = (value: string | null) => (value && /^https?:\/\//i.test(value) ? webUrl(value, value) : null);

// Common zone names Date.parse does not know.
const ZONES: Record<string, string> = {
    UTC: "+0000", WET: "+0000", WEST: "+0100", BST: "+0100", CET: "+0100", CEST: "+0200", MET: "+0100", MEST: "+0200",
    EET: "+0200", EEST: "+0300", MSK: "+0300", IST: "+0530", PKT: "+0500", ICT: "+0700", WIB: "+0700", HKT: "+0800",
    SGT: "+0800", AWST: "+0800", JST: "+0900", KST: "+0900", ACST: "+0930", AEST: "+1000", AEDT: "+1100", NZST: "+1200",
    NZDT: "+1300", AKST: "-0900", AKDT: "-0800", HST: "-1000", AST: "-0400", ADT: "-0300", NST: "-0330", NDT: "-0230",
};

/** ISO date from the first value that parses, or null. */
function isoDate(...values: (string | undefined)[]): string | null {
    for (const value of values) {
        const text = value?.trim();
        if (!text) continue;
        let time = Date.parse(text);
        if (Number.isNaN(time)) {
            const zone = text.match(/\s\(?([A-Z]{2,5})\)?$/)?.[1];
            if (zone && ZONES[zone]) time = Date.parse(text.replace(/\s\(?[A-Z]{2,5}\)?$/, ` ${ZONES[zone]}`));
        }
        if (Number.isNaN(time)) continue;
        const year = new Date(time).getUTCFullYear();
        if (year >= 1995 && year <= 2200) return new Date(time).toISOString();
    }
    return null;
}

const toLength = (value: string) => (/^\d+$/.test(value) ? Number(value) : null);

// ---------- HTML ----------

const REMOVE = "script, style, noscript, iframe, frame, frameset, object, embed, applet, form, input, button, select, textarea, link, meta, base, template, svg, math";
const URL_ATTRIBUTES = new Set(["href", "src", "poster", "cite", "background", "action", "longdesc", "xlink:href"]);
const BLOCKS = "p, div, li, ul, ol, dl, dt, dd, h1, h2, h3, h4, h5, h6, blockquote, pre, table, tr, section, article, header, footer, aside, figure, figcaption, hr";

/** Cleans article HTML (no scripts, handlers or javascript: links; absolute addresses) and reads its text and first image. */
function readHtml(html: string, base: string) {
    if (!html.trim()) return { html: "", text: "", image: null as string | null };
    const $ = load(html, null, false);
    $(REMOVE).remove();
    let image: string | null = null;
    $("*").each((_, node) => {
        if (kind(node) !== "tag") return;
        const element = node as Element;
        for (const name of Object.keys(element.attribs)) {
            const lower = name.toLowerCase();
            if (lower.startsWith("on") || lower === "srcdoc" || lower === "srcset" || lower === "formaction") {
                delete element.attribs[name];
            } else if (URL_ATTRIBUTES.has(lower)) {
                const value = element.attribs[name].trim();
                const resolved = lower === "href" && /^mailto:/i.test(value) ? value : webUrl(value, base);
                if (resolved) element.attribs[name] = resolved;
                else delete element.attribs[name];
            }
        }
        // Skip tracking pixels.
        if (!image && element.name === "img" && element.attribs.src && element.attribs.width !== "1" && element.attribs.height !== "1") {
            image = element.attribs.src;
        }
    });
    const clean = $.root().html() ?? "";
    $("br").replaceWith("\n");
    $(BLOCKS).each((_, element) => {
        $(element).before("\n").after("\n");
    });
    return { html: clean, text: squash($.root().text()), image };
}

/** HTML cut to about `max` characters, with its tags closed again. */
export function cutHtml(html: string, max: number) {
    if (html.length <= max) return html;
    return load(html.slice(0, max).replace(/<[^>]*$/, ""), null, false).root().html() ?? "";
}

/** The article as later steps see it, without the keys used to recognise it. */
export const toArticle = (item: ParsedItem): FeedArticle => {
    const article: Partial<ParsedItem> = { ...item };
    delete article.key;
    delete article.keys;
    return article as FeedArticle;
};

/** An article with its text and HTML trimmed to `max` characters each. */
export const trimArticle = <T extends FeedArticle>(article: T, max: number): T =>
    article.content.length <= max && article.html.length <= max
        ? article
        : { ...article, content: cut(article.content, max), html: cutHtml(article.html, max) };

// ---------- keys ----------

/** Link without tracking parameters or #fragment, so the same article is recognised. */
function linkIdentity(link: string) {
    try {
        const url = new URL(link);
        url.hash = "";
        for (const name of [...url.searchParams.keys()]) if (/^(utm_|fbclid$|gclid$|mc_[ce]id$)/i.test(name)) url.searchParams.delete(name);
        return url.toString();
    } catch {
        return link;
    }
}

function withKeys(raw: RawItem[], siteLink: string | null): ParsedItem[] {
    // The same article listed twice counts once.
    const distinct = new Map<string, RawItem>();
    for (const item of raw) {
        const signature = hash(JSON.stringify([item.guid, item.link, item.title, item.published, item.summary.slice(0, 300)]));
        if (!distinct.has(signature)) distinct.set(signature, item);
    }
    const site = siteLink ? linkIdentity(siteLink) : null;
    const candidates = [...distinct.values()].map((item) => {
        const link = item.link ? linkIdentity(item.link) : null;
        return {
            item,
            keys: [
                item.guid ? hash(`g:${item.guid}`) : null,
                // Feeds that link every article to their home page say nothing with the link.
                link && link !== site ? hash(`l:${link}`) : null,
                hash(`c:${item.title}\n${item.published ?? ""}\n${item.summary.slice(0, 300)}`),
            ].filter((key): key is string => !!key),
        };
    });
    // A key several articles share (a feed repeating one guid or link) identifies none of them.
    const counts = new Map<string, number>();
    for (const { keys } of candidates) for (const key of keys) counts.set(key, (counts.get(key) ?? 0) + 1);
    return candidates.flatMap(({ item, keys }) => {
        const usable = keys.filter((key) => counts.get(key) === 1);
        return usable.length ? [{ ...item, key: usable[0], keys: usable }] : [];
    });
}

// ---------- RSS 2.0 and RSS 1.0 ----------

function mediaImage(node: Element, base: string): string | null {
    for (const group of [node, ...all(node, "media:group")]) {
        const thumbnail = webUrl(attr(first(group, "media:thumbnail"), "url"), base);
        if (thumbnail) return thumbnail;
        for (const content of all(group, "media:content")) {
            const type = attr(content, "type");
            const medium = attr(content, "medium");
            const url = attr(content, "url");
            if (medium === "image" || type.startsWith("image/") || (!type && !medium && /\.(jpe?g|png|gif|webp|avif)(\?|$)/i.test(url))) {
                const resolved = webUrl(url, base);
                if (resolved) return resolved;
            }
        }
    }
    return null;
}

/** "jane@example.com (Jane Doe)" → "Jane Doe". */
const personName = (value: string) => {
    const text = oneLine(value);
    return text.match(/\(([^)]+)\)\s*$/)?.[1].trim() || text || null;
};

function rssItem(item: Element, url: string, feedTitle: string): RawItem {
    const description = textOf(first(item, "description"));
    const encoded = textOf(first(item, "content:encoded"));
    const body = readHtml(encoded || description, url);
    const summary = cut(encoded && description ? readHtml(description, url).text : body.text, SUMMARY_MAX);

    const guidElement = first(item, "guid");
    const guid = oneLine(textOf(guidElement)) || attr(item, "rdf:about") || null;
    const permalink = guid && attr(guidElement, "ispermalink").toLowerCase() !== "false" ? absoluteUrl(guid) : null;
    const atomLink = all(item, "atom:link").find((link) => (attr(link, "rel") || "alternate") === "alternate");

    const enclosureElement = first(item, "enclosure");
    const enclosureUrl = webUrl(attr(enclosureElement, "url"), url);
    const enclosure = enclosureUrl ? { url: enclosureUrl, type: attr(enclosureElement, "type") || null, length: toLength(attr(enclosureElement, "length")) } : null;

    return {
        title: plain(textOf(first(item, "title"))) || cut(oneLine(summary), 100) || "(untitled)",
        link: webUrl(textOf(first(item, "feedburner:origlink")), url)
            ?? webUrl(textOf(first(item, "link")), url)
            ?? permalink
            ?? webUrl(attr(atomLink, "href"), url),
        guid,
        published: isoDate(textOf(first(item, "pubdate")), textOf(first(item, "dc:date")), textOf(first(item, "atom:published")), textOf(first(item, "published"))),
        updated: isoDate(textOf(first(item, "atom:updated")), textOf(first(item, "dcterms:modified")), textOf(first(item, "updated"))),
        author: personName(textOf(first(item, "dc:creator")) || textOf(first(item, "author")) || textOf(first(item, "itunes:author"))),
        summary,
        content: cut(body.text, CONTENT_MAX),
        html: cutHtml(body.html, CONTENT_MAX),
        categories: unique(all(item, "category", "dc:subject").map((element) => plain(textOf(element))).filter(Boolean)).slice(0, 20),
        image: mediaImage(item, url)
            ?? (enclosure?.type?.startsWith("image/") ? enclosure.url : null)
            ?? webUrl(attr(first(item, "itunes:image"), "href"), url)
            ?? body.image,
        enclosure,
        feed: { title: feedTitle, url },
    };
}

function parseRss(root: Element, url: string, format: "rss" | "rdf"): ParsedFeed {
    const channel = first(root, "channel") ?? root;
    const selfLink = all(channel, "atom:link").find((link) => attr(link, "rel") === "alternate");
    const info: ParsedFeed["info"] = {
        title: plain(textOf(first(channel, "title"))) || shortUrl(url),
        link: webUrl(textOf(first(channel, "link")), url) ?? webUrl(attr(selfLink, "href"), url),
        description: cut(plain(textOf(first(channel, "description"))), 500),
        image: webUrl(textOf(first(first(channel, "image"), "url")), url) ?? webUrl(attr(first(channel, "itunes:image"), "href"), url),
        language: oneLine(textOf(first(channel, "language", "dc:language"))) || null,
        format,
    };
    // RSS 2.0 keeps items in the channel; RSS 1.0 keeps them next to it.
    const items = [...all(channel, "item"), ...(channel === root ? [] : all(root, "item"))];
    return { info, items: withKeys(items.map((item) => rssItem(item, url, info.title)), info.link) };
}

// ---------- Atom ----------

const atom = (name: string) => [name, `atom:${name}`];

/** HTML of an Atom text construct (text, html or xhtml). */
function atomHtml($: CheerioAPI, element: Element | undefined) {
    if (!element) return "";
    const type = attr(element, "type").toLowerCase();
    if (type === "xhtml") return $(first(element, "div", "xhtml:div") ?? element).html() ?? "";
    if (type === "html" || type === "text/html") return textOf(element);
    return escapeHtml(textOf(element)).replace(/\n/g, "<br>");
}

function atomLink(node: Element, base: string, rel: string) {
    const links = all(node, ...atom("link"));
    const relOf = (link: Element) => attr(link, "rel") || "alternate";
    const pick = links.find((link) => relOf(link) === rel && (rel !== "alternate" || !attr(link, "type") || /html/i.test(attr(link, "type"))))
        ?? links.find((link) => relOf(link) === rel);
    return pick ? webUrl(attr(pick, "href"), base) : null;
}

function parseAtom($: CheerioAPI, root: Element, url: string): ParsedFeed {
    const feedAuthor = oneLine(textOf(first(first(root, ...atom("author")), ...atom("name")))) || null;
    const info: ParsedFeed["info"] = {
        title: plain(textOf(first(root, ...atom("title")))) || shortUrl(url),
        link: atomLink(root, url, "alternate"),
        description: cut(plain(textOf(first(root, ...atom("subtitle"), ...atom("tagline")))), 500),
        image: webUrl(textOf(first(root, ...atom("logo"), ...atom("icon"))), url),
        language: attr(root, "xml:lang") || null,
        format: "atom",
    };

    const items = all(root, ...atom("entry")).map((entry): RawItem => {
        const contentElement = first(entry, ...atom("content"));
        const contentSource = contentElement && attr(contentElement, "src") ? webUrl(attr(contentElement, "src"), url) : null;
        const body = readHtml(contentSource ? "" : atomHtml($, contentElement), url);
        const summaryElement = first(entry, ...atom("summary"));
        // YouTube and others put the description in a media:group.
        const mediaDescription = textOf(first(first(entry, "media:group"), "media:description"));
        const summaryText = summaryElement ? readHtml(atomHtml($, summaryElement), url).text : body.text || squash(mediaDescription);
        const enclosureLink = all(entry, ...atom("link")).find((link) => attr(link, "rel") === "enclosure");
        const enclosureUrl = webUrl(attr(enclosureLink, "href"), url);
        const enclosure = enclosureUrl ? { url: enclosureUrl, type: attr(enclosureLink, "type") || null, length: toLength(attr(enclosureLink, "length")) } : null;
        const summary = cut(summaryText, SUMMARY_MAX);
        return {
            title: plain(textOf(first(entry, ...atom("title")))) || cut(oneLine(summary), 100) || "(untitled)",
            link: atomLink(entry, url, "alternate") ?? contentSource,
            guid: oneLine(textOf(first(entry, ...atom("id")))) || null,
            published: isoDate(textOf(first(entry, ...atom("published"))), textOf(first(entry, ...atom("issued"))), textOf(first(entry, ...atom("created")))),
            updated: isoDate(textOf(first(entry, ...atom("updated"))), textOf(first(entry, ...atom("modified")))),
            author: oneLine(textOf(first(first(entry, ...atom("author")), ...atom("name")))) || feedAuthor,
            summary,
            content: cut(body.text || squash(mediaDescription), CONTENT_MAX),
            html: cutHtml(body.html, CONTENT_MAX),
            categories: unique(all(entry, ...atom("category")).map((category) => oneLine(attr(category, "label") || attr(category, "term"))).filter(Boolean)).slice(0, 20),
            image: mediaImage(entry, url) ?? (enclosure?.type?.startsWith("image/") ? enclosure.url : null) ?? body.image,
            enclosure,
            feed: { title: info.title, url },
        };
    });
    return { info, items: withKeys(items, info.link) };
}

// ---------- JSON Feed ----------

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => !!value && typeof value === "object" && !Array.isArray(value);
const str = (value: unknown) => (typeof value === "string" ? value : typeof value === "number" ? String(value) : "");
const authorOf = (value: Json) => {
    const authors = Array.isArray(value.authors) ? value.authors.filter(isObject) : [];
    return oneLine(str(authors[0]?.name) || str(isObject(value.author) ? value.author.name : "")) || null;
};

function parseJsonFeed(text: string, url: string): ParsedFeed | null {
    let data: unknown;
    try {
        data = JSON.parse(text);
    } catch {
        return null;
    }
    if (!isObject(data) || !Array.isArray(data.items) || !str(data.version).includes("jsonfeed.org")) return null;
    const feedAuthor = authorOf(data);
    const info: ParsedFeed["info"] = {
        title: oneLine(str(data.title)) || shortUrl(url),
        link: webUrl(str(data.home_page_url), url),
        description: cut(oneLine(str(data.description)), 500),
        image: webUrl(str(data.icon) || str(data.favicon), url),
        language: str(data.language) || null,
        format: "json",
    };
    const items = data.items.filter(isObject).map((item): RawItem => {
        const plainText = str(item.content_text);
        const body = str(item.content_html)
            ? readHtml(str(item.content_html), url)
            : { html: escapeHtml(plainText).replace(/\n/g, "<br>"), text: squash(plainText), image: null };
        const summary = cut(squash(str(item.summary)) || body.text, SUMMARY_MAX);
        const attachment = Array.isArray(item.attachments) ? item.attachments.find(isObject) : undefined;
        const attachmentUrl = attachment ? webUrl(str(attachment.url), url) : null;
        const size = attachment ? Number(attachment.size_in_bytes) : NaN;
        return {
            title: plain(str(item.title)) || cut(oneLine(summary), 100) || "(untitled)",
            link: webUrl(str(item.url), url) ?? webUrl(str(item.external_url), url),
            guid: oneLine(str(item.id)) || null,
            published: isoDate(str(item.date_published)),
            updated: isoDate(str(item.date_modified)),
            author: authorOf(item) ?? feedAuthor,
            summary,
            content: cut(body.text, CONTENT_MAX),
            html: cutHtml(body.html, CONTENT_MAX),
            categories: Array.isArray(item.tags) ? unique(item.tags.map(str).map(oneLine).filter(Boolean)).slice(0, 20) : [],
            image: webUrl(str(item.image), url) ?? webUrl(str(item.banner_image), url) ?? body.image,
            enclosure: attachmentUrl ? { url: attachmentUrl, type: str(attachment?.mime_type) || null, length: Number.isFinite(size) ? size : null } : null,
            feed: { title: info.title, url },
        };
    });
    return { info, items: withKeys(items, info.link) };
}

// ---------- web pages ----------

const FEED_TYPES = ["application/rss+xml", "application/atom+xml", "application/feed+json", "application/rdf+xml", "application/xml", "text/xml"];

/** Feeds a web page links to with <link rel="alternate">. */
function discoverFeeds(html: string, url: string): DiscoveredFeed[] {
    const $ = load(html);
    const found: DiscoveredFeed[] = [];
    $("link[href]").each((_, element) => {
        const rel = (element.attribs.rel ?? "").toLowerCase().split(/\s+/);
        const type = (element.attribs.type ?? "").toLowerCase().split(";")[0].trim();
        const title = oneLine(element.attribs.title ?? "");
        // WordPress lists its REST API as application/json; only accept JSON that calls itself a feed.
        const isFeed = FEED_TYPES.includes(type) || (type === "application/json" && /feed/i.test(title));
        const href = rel.includes("alternate") && isFeed ? webUrl(element.attribs.href, url) : null;
        if (href && !found.some((feed) => feed.url === href)) found.push({ url: href, title, type });
    });
    return found.slice(0, 10);
}

/** Parses a feed (or finds the feeds a web page links to). `url` is the address it came from. */
export function parseFeed(text: string, url: string, contentType = ""): ParseResult {
    const body = text.replace(/^﻿/, "").trimStart();
    if (body.startsWith("{") || body.startsWith("[")) {
        const feed = parseJsonFeed(body, url);
        return feed ? { kind: "feed", feed } : { kind: "unknown", reason: "This address returns JSON, but not a JSON Feed." };
    }
    if (/^(?:<!--[\s\S]*?-->\s*)*<!doctype html|^(?:<!--[\s\S]*?-->\s*)*<html[\s>]/i.test(body) || (contentType === "text/html" && !body.startsWith("<?xml"))) {
        return { kind: "html", feeds: discoverFeeds(body, url) };
    }
    if (!body.startsWith("<")) return { kind: "unknown", reason: "This address does not return a feed." };

    const $ = load(body, { xml: true });
    const root = elements($.root()[0])[0];
    const name = root?.name.toLowerCase();
    if (name === "rss") return { kind: "feed", feed: parseRss(root, url, "rss") };
    if (name === "rdf:rdf" || name === "rdf") return { kind: "feed", feed: parseRss(root, url, "rdf") };
    if (name === "feed" || name === "atom:feed") return { kind: "feed", feed: parseAtom($, root, url) };
    if (name === "html") return { kind: "html", feeds: discoverFeeds(body, url) };
    return { kind: "unknown", reason: "This address returns XML, but not an RSS or Atom feed." };
}
