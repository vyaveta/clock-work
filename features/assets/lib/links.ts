import type { PickKind } from "../types";
import type { AssetKind } from "./kinds";
import { MAX_CAPTION, withCommas } from "./limits";

/**
 * Links to files that stay in a person's own storage, the way they are typed into the Assets step: one per line, with
 * an optional caption after a "|". Clock Work keeps the links and never the files. Written up in
 * documentation/ASSETS_AND_APIFY_NODES.md.
 */

/** Links typed into one step. */
export const MAX_LINKS = 100;
/** Links one step may choose from when it runs: a variable can give a whole list of them. */
export const MAX_RUN_LINKS = 1000;
export const MAX_LINK_CHARS = 2048;
/** Everything typed into the box, captions included, so a step's settings stay small. */
export const MAX_LINKS_CHARS = 60_000;
/** "Check links" looks at this many per request. */
export const LINKS_PER_CHECK = 10;

const HAS_VARIABLE = /\{\{[^}]+\}\}/;
/** The end of a path that names a file, and not a page or a script. */
const FILE_ENDING = /\.(?:jpe?g|png|webp|gif|avif|heic|bmp|mp4|mov|m4v|webm|pdf|docx?|txt)$/i;

const clip = (text: string, max = 60) => (text.length > max ? `${text.slice(0, max)}…` : text);

export function isWebAddress(text: string) {
    try {
        const { protocol, hostname } = new URL(text);
        return (protocol === "https:" || protocol === "http:") && hostname !== "";
    } catch {
        return false;
    }
}

export type LinkLine = {
    /** Which line of the box it is on, counted from 1. */
    line: number;
    link: string;
    caption: string;
    /** The link comes from an earlier step, so what it is, and whether it is one link or many, is only known in a run. */
    hasVariables: boolean;
};

/** Where the caption begins: the first "|" that is not inside a {{variable}}. -1 when there is none. */
function captionAt(line: string) {
    let depth = 0;
    for (let index = 0; index < line.length; index++) {
        if (line.startsWith("{{", index)) depth += 1;
        else if (line.startsWith("}}", index)) depth = Math.max(0, depth - 1);
        else if (line[index] === "|" && depth === 0) return index;
        else continue;
        index += 1;
    }
    return -1;
}

/** Several links on one line, with spaces or commas between them, are several links. */
const splitLinks = (text: string) => text.split(/[\s,;]+(?=https?:\/\/)/i).map((part) => part.trim().replace(/[,;]+$/, "")).filter(Boolean);

/** The links in the box, in order. Nothing is judged here: see linksProblem. */
export function parseLinks(text: string): LinkLine[] {
    return text.split(/\r?\n/).flatMap((raw, index) => {
        const line = raw.trim();
        if (!line) return [];
        const cut = captionAt(line);
        const link = (cut < 0 ? line : line.slice(0, cut)).trim();
        const caption = cut < 0 ? "" : line.slice(cut + 1).trim();
        const hasVariables = HAS_VARIABLE.test(link);
        const parts = hasVariables || !link ? [link] : splitLinks(link);
        return parts.map((part) => ({ line: index + 1, link: part, caption, hasVariables }));
    });
}

/** True when the box holds exactly one link that is written out: the step then always gives that one. */
export function isOneLink(text: string) {
    const lines = parseLinks(text);
    return lines.length === 1 && !lines[0].hasVariables;
}

/** The first thing wrong with what is typed in the box, or null. Used by the dialog and by the run. */
export function linksProblem(text: string): string | null {
    const lines = parseLinks(text);
    if (!lines.length) return "Paste at least one link, such as https://example.com/photos/beach.jpg.";
    if (lines.length > MAX_LINKS) return `That is ${withCommas(lines.length)} links. One step can hold up to ${MAX_LINKS}.`;
    if (text.length > MAX_LINKS_CHARS) return `That is too much text for one step. The links and captions can be up to ${withCommas(MAX_LINKS_CHARS)} characters together.`;
    for (const { line, link, caption, hasVariables } of lines) {
        const where = lines.length > 1 ? `Line ${line}: ` : "";
        if (!link) return `${where}There is a caption but no link. Write the link first, then | and the caption.`;
        if (link.length > MAX_LINK_CHARS) return `${where}The link is too long: up to ${withCommas(MAX_LINK_CHARS)} characters.`;
        if (!hasVariables && !isWebAddress(link)) return `${where}“${clip(link)}” is not a web address. A link starts with https://.`;
        if (!HAS_VARIABLE.test(caption) && caption.length > MAX_CAPTION) return `${where}The caption is ${withCommas(caption.length)} characters. It can be up to ${withCommas(MAX_CAPTION)}.`;
    }
    return null;
}

/**
 * A share link opens a page around the file. For the storage people use most, this is the address of the file itself.
 * Any other link stays the same, with spaces and accents written the way every service can read ("beach%20day.jpg").
 */
export function directLink(link: string): string {
    let url: URL;
    try {
        url = new URL(link);
    } catch {
        return link;
    }
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    if (host === "drive.google.com") {
        const id = /^\/file\/(?:u\/\d+\/)?d\/([\w-]+)/.exec(url.pathname)?.[1]
            ?? (/^\/(?:open|uc)$/.test(url.pathname) ? url.searchParams.get("id") : null);
        if (!id) return url.href;
        const direct = new URL("https://drive.google.com/uc?export=download");
        direct.searchParams.set("id", id);
        // Files shared before 2021 may need this second key.
        const resourceKey = url.searchParams.get("resourcekey");
        if (resourceKey) direct.searchParams.set("resourcekey", resourceKey);
        return direct.toString();
    }
    if (host === "dropbox.com" && /^\/(?:s|scl\/fi)\//.test(url.pathname)) {
        url.searchParams.delete("dl");
        url.searchParams.set("raw", "1");
        return url.toString();
    }
    if (host === "github.com") {
        const file = /^\/([^/]+)\/([^/]+)\/blob\/(.+)$/.exec(url.pathname);
        if (file) return `https://raw.githubusercontent.com/${file[1]}/${file[2]}/${file[3]}`;
    }
    return url.href;
}

/** What storages add to a link to sign it: Amazon S3 and the many that work like it, CloudFront, Google Cloud. */
const SIGNATURE = /^(?:x-(?:amz|goog)-.+|awsaccesskeyid|googleaccessid|key-pair-id)$/i;
/** Words they use too, but with which another site may say which file it is. */
const MAYBE_SIGNATURE = /^(?:signature|expires|policy|token)$/i;
/** Azure's short names, which only mean this next to a "sig". */
const AZURE_SIGNATURE = /^(?:sig|s[eiprtv]|sip|spr|sk(?:oid|tid|t|e|s|v))$/i;

/** The file a link leads to, whoever signed it and until when: a private file gets another link each time, and is still the same file. */
export function linkIdentity(link: string) {
    try {
        const url = new URL(link);
        const names = [...new Set(url.searchParams.keys())];
        const azure = names.includes("sig");
        // "/object/sign/" is Supabase, where a file's name may have no ending.
        const pathNamesFile = FILE_ENDING.test(url.pathname) || url.pathname.includes("/object/sign/") || names.some((name) => SIGNATURE.test(name));
        const signed = names.filter((name) => SIGNATURE.test(name) || (pathNamesFile && MAYBE_SIGNATURE.test(name)) || (azure && AZURE_SIGNATURE.test(name)));
        if (!signed.length) return link;
        for (const name of signed) url.searchParams.delete(name);
        return url.toString();
    } catch {
        return link;
    }
}

/** What to call a link's file: the last part of its address, or the site when that says nothing. */
export function linkName(link: string) {
    try {
        const url = new URL(link);
        if (url.hostname === "drive.google.com") return "Google Drive file";
        const last = url.pathname.split("/").filter(Boolean).at(-1);
        if (!last) return url.hostname;
        try {
            return decodeURIComponent(last);
        } catch {
            return last;
        }
    } catch {
        return clip(link);
    }
}

/** A file in the person's own storage: the address of the file itself, and the caption typed after it. */
export type OwnLink = { url: string; caption: string };

export type ResolvedLinks = {
    links: OwnLink[];
    /** They are a list to go through, also when only one is in it now: several lines, or a variable that holds a list. */
    list: boolean;
    /** Lines that gave no link this time, and why. */
    unusable: string[];
};

/** What people call the column with a file's link. A row can hold other links too, such as the one of its page. */
const KIND_COLUMNS: Record<AssetKind, string> = { image: "image|photo|picture|img|pic", video: "video|reel|clip|movie", document: "document|doc|pdf|file" };
const FILE_COLUMNS = [...Object.values(KIND_COLUMNS), "media", "asset", "attachment"].join("|");
/** Such a word on its own: "image_url", "Photo 2" and "imageurl", but not "profile" or "photographer". */
const named = (words: string) => new RegExp(`(?:^|[^a-z])(?:${words})s?(?:url|link|src)?(?![a-z])`);
/** A column that is there for the link, and not for the file's name or size. */
const holdsLink = (words: string) => new RegExp(`(?:^|[^a-z])(?:${words})s?[\\s_-]*(?:url|link|src)?$`);
/** Small copies of a picture, and pictures of something else: only for a row that has nothing better. */
const LESSER = /thumb|preview|small|icon|avatar|logo/;

type Cell = { /** The columns it is under, in small letters: "fields.cover image.url". */ name: string; /** Empty when there is nothing in it, or no text. */ text: string };

function cellsIn(value: unknown, name = "", depth = 0): Cell[] {
    if (!value || typeof value !== "object") return [{ name, text: typeof value === "string" ? value.trim() : "" }];
    const inside = Object.entries(value);
    if (!inside.length || depth > 5) return [{ name, text: "" }];
    return inside.flatMap(([key, inner]) => cellsIn(inner, Array.isArray(value) ? name : `${name}${name && "."}${key.replace(/([a-z\d])([A-Z])/g, "$1 $2").toLowerCase()}`, depth + 1));
}

/** The file of one row, such as a row of the person's own database, and its caption when it has a column for that. Null when it has none. */
export function linkOfRow(row: object, kind: PickKind = "any"): OwnLink | null {
    const cells = cellsIn(row);
    const links = cells.filter(({ text }) => isWebAddress(text)).sort((a, b) => Number(LESSER.test(a.name)) - Number(LESSER.test(b.name)));
    const caption = cells.find(({ name }) => /(?:^|[^a-z])caption$/.test(name))?.text ?? "";
    for (const words of kind === "any" ? [FILE_COLUMNS] : [KIND_COLUMNS[kind], FILE_COLUMNS]) {
        const found = links.find(({ name }) => named(words).test(name));
        if (found) return { url: found.text, caption };
        // The column for the file is empty: a link elsewhere in the row leads to something else.
        if (cells.some(({ name, text }) => !text && holdsLink(words).test(name))) return null;
    }
    const best = links.find(({ text }) => FILE_ENDING.test(new URL(text).pathname)) ?? links.find(({ name }) => /(?:^|[^a-z])(?:url|link|src|href)$/.test(name)) ?? links[0];
    return best ? { url: best.text, caption } : null;
}

/** What a filled-in variable holds: rows come as they are, or as the JSON text that {{json ...}} and AI steps make of them. */
function rowsOf(filled: unknown): unknown[] | null {
    let value = filled;
    if (typeof value === "string") {
        if (!/^\s*[[{]/.test(value)) return null;
        try {
            value = JSON.parse(value);
        } catch {
            return null;
        }
    }
    return Array.isArray(value) ? value : value && typeof value === "object" ? [value] : null;
}

/** Links in a text that an earlier step made: a plain list, bullets or a sentence with links in it. */
function linksInText(text: string) {
    const parts = splitLinks(text);
    if (parts.every(isWebAddress)) return parts;
    const found = text.match(/https?:\/\/[^\s"'<>\\^`{}|[\]]+/gi)?.map((link) => {
        const trimmed = link.replace(/[.,;:!?]+$/, "");
        return trimmed.includes("(") ? trimmed : trimmed.replace(/\)+$/, "");
    });
    return found ?? parts;
}

type Filling = {
    /** Fills in the variables of a text. */
    fill: (template: string) => string;
    /** What a text that is one variable and nothing else holds, so that rows stay rows. */
    value?: (template: string) => unknown;
    /** What the step picks from: a row may have a column for a picture and one for a video. */
    kind?: PickKind;
};

/**
 * The links a run chooses from. A row gives one link, and its own caption unless the line has one. A link that is there
 * twice counts once. What gave no link is left out and said in `unusable`.
 */
export function resolveLinks(text: string, { fill, value = fill, kind }: Filling): ResolvedLinks {
    const links = new Map<string, OwnLink>();
    const unusable: string[] = [];
    const lines = parseLinks(text);
    let list = lines.length > 1;
    const add = (address: string, caption: string, from: string) => {
        if (!isWebAddress(address)) {
            unusable.push(`${from}“${clip(address)}”, which is not a web address`);
            return;
        }
        const url = directLink(address);
        const file = linkIdentity(url);
        if (!links.has(file)) links.set(file, { url, caption });
    };
    for (const { link, caption, hasVariables } of lines) {
        const words = HAS_VARIABLE.test(caption) ? fill(caption).trim() : caption;
        if (!hasVariables) {
            add(link, words, "");
            continue;
        }
        const from = `${clip(link)} gave `;
        const held = value(link);
        const rows = rowsOf(held);
        // One row, such as {{supabase.row}}, is not a list.
        list ||= Array.isArray(held) || (typeof held === "string" && rows !== null && held.trimStart().startsWith("["));
        const filled = rows ? "" : (typeof held === "string" ? held : fill(link)).trim();
        if (rows ? !rows.length : !filled) {
            unusable.push(`${clip(link)} is empty in this run, so it gave no link`);
            continue;
        }
        let without = 0;
        for (const row of rows ?? [filled]) {
            if (row && typeof row === "object") {
                const found = linkOfRow(row, kind);
                if (found) add(found.url, words || found.caption, from);
                else without += 1;
            } else if (row === null || row === undefined || row === "") {
                without += 1;
            } else {
                for (const part of linksInText(String(row).trim())) add(part, words, from);
            }
        }
        if (without) unusable.push(`${without === 1 ? "1 row" : `${withCommas(without)} rows`} of ${clip(link)} had no link`);
    }
    return { links: [...links.values()], list: list || links.size > 1, unusable };
}
