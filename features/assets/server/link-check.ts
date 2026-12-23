import "server-only";
import { SafeFetchError, UnsafeUrlError, headerValue, safeFetch } from "@/lib/safe-fetch";
import { instagramFit, instagramVideoFit, readPicture } from "../lib/image-info";
import { sniffDocument, sniffVideo, type AssetKind } from "../lib/kinds";
import { linkName } from "../lib/links";
import { MAX_NAME } from "../lib/limits";
import type { LinkFile, PickKind } from "../types";

/**
 * Looks at a file in a person's own storage without downloading it: its first bytes say what it is and how big the
 * picture is. A link that opens a web page, is private or is broken is found out here, in plain words, and not by the
 * service a post goes to. Written up in documentation/ASSETS_AND_APIFY_NODES.md.
 */

/** Enough for a JPEG that starts with a large preview and colour profile; every other format says its size sooner. */
const FIRST_BYTES = 256 * 1024;
const TIMEOUT_MS = 10_000;
const BROWSER = "Mozilla/5.0 (compatible; ClockWork/1.0)";

/** Why a link can't be used, in words meant for the person. `transient`: it may work on a later try. */
export class LinkError extends Error {
    constructor(message: string, readonly transient = false) {
        super(message);
        this.name = "LinkError";
    }
}

const isHtml = (contentType: string, body: Buffer) =>
    contentType === "text/html" || contentType === "application/xhtml+xml" || /^[\s\ufeff]*<(?:!doctype html|html|head|body)\b/i.test(body.subarray(0, 512).toString("utf8"));

/** Why a link that opened a web page did not give its file, or null when it opened no web page. */
export function webPageReason({ url, contentType, body }: { url: string; contentType: string; body: Buffer }) {
    if (!isHtml(contentType, body)) return null;
    const host = new URL(url).hostname.toLowerCase();
    if (host === "photos.google.com") return "This is a Google Photos page. Google Photos gives its pictures no address of their own, so keep them somewhere else, such as Google Drive.";
    if (host === "accounts.google.com" || host === "drive.google.com" || host === "drive.usercontent.google.com") return "Google Drive showed a page instead of the file. Set its sharing to “Anyone with the link”. A file over 100 MB can't be used this way.";
    if (/(^|\.)dropbox\.com$/.test(host)) return "Dropbox showed a page instead of the file. Use the share link of the file itself, not of its folder.";
    return "This link opens a web page, not a file. Open the picture on its own and copy that address.";
}

/** The file's name as its site gives it, such as `attachment; filename="beach.jpg"`. */
function nameFromHeader(disposition: string | undefined) {
    const encoded = /filename\*\s*=\s*(?:utf-8|iso-8859-1)?'[^']*'([^;]+)/i.exec(disposition ?? "")?.[1];
    if (encoded) {
        try {
            return decodeURIComponent(encoded.trim());
        } catch { /* The plain name below is used. */ }
    }
    return /filename\s*=\s*(?:"([^"]+)"|([^;]+))/i.exec(disposition ?? "")?.slice(1).find(Boolean)?.trim();
}

/** The whole file's size: from "bytes 0-262143/1843200" when a part was sent, or the length of all of it. */
function wholeSize(status: number, headers: Awaited<ReturnType<typeof safeFetch>>["headers"], read: number) {
    if (status === 206) {
        const total = /\/(\d+)\s*$/.exec(headerValue(headers, "content-range") ?? "")?.[1];
        return total ? Number(total) : null;
    }
    const length = headerValue(headers, "content-encoding") ? undefined : headerValue(headers, "content-length");
    if (length && /^\d+$/.test(length)) return Number(length);
    return read < FIRST_BYTES ? read : null;
}

const oneLine = (name: string) => name.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_NAME);

/** What a link leads to. Throws a LinkError that says what is wrong with it. */
export async function inspectLink(link: string): Promise<LinkFile> {
    let response: Awaited<ReturnType<typeof safeFetch>>;
    try {
        response = await safeFetch(link, {
            onlyFirst: FIRST_BYTES,
            timeoutMs: TIMEOUT_MS,
            // Asked for as a browser asks for a picture, without the formats Instagram can't take: some sites answer with the best one a browser says it knows.
            headers: { "user-agent": BROWSER, accept: "image/jpeg,image/png,image/*;q=0.8,video/*;q=0.8,*/*;q=0.5" },
        });
    } catch (error) {
        if (error instanceof UnsafeUrlError) throw new LinkError(`${error.message} A file can only be used from an address on the internet.`);
        if (error instanceof SafeFetchError) {
            const refused = error.status === 401 || error.status === 403;
            throw new LinkError(refused ? `${error.message} The file must open for anyone, without signing in.` : error.message, error.transient);
        }
        throw error;
    }

    const { body, contentType, headers, status } = response;
    if (!body.length) throw new LinkError("There is an empty file at this link.");
    const name = oneLine(nameFromHeader(headerValue(headers, "content-disposition")) ?? linkName(link)) || "File";
    const file = { name, width: null, height: null, sizeBytes: wholeSize(status, headers, body.length) };

    const picture = readPicture(body);
    if (picture) return { ...file, kind: "image", mimeType: picture.mimeType, width: picture.size?.width ?? null, height: picture.size?.height ?? null };
    const video = sniffVideo(body);
    if (video) return { ...file, kind: "video", mimeType: video.mimeType };
    const page = webPageReason(response);
    if (page) throw new LinkError(page);
    // Less common pictures and videos (TIFF, AVI) are taken at their site's word.
    if (/^(image|video)\//.test(contentType)) return { ...file, kind: contentType.startsWith("image/") ? "image" : "video", mimeType: contentType };
    return { ...file, kind: "document", mimeType: sniffDocument(body, name)?.mimeType ?? (contentType || "application/octet-stream") };
}

const A_KIND: Record<AssetKind, string> = { image: "a picture", video: "a video", document: "a document" };

/** Why a file is not what a step picks from, or null when it is. */
export const wrongKind = (file: Pick<LinkFile, "kind">, wanted: PickKind) =>
    wanted === "any" || file.kind === wanted ? null : `It is ${A_KIND[file.kind]}, and this step picks ${wanted === "image" ? "pictures" : wanted === "video" ? "videos" : "documents"}.`;

const FORMATS: Record<string, string> = {
    "image/jpeg": "JPEG", "image/png": "PNG", "image/webp": "WebP", "image/gif": "GIF", "image/avif": "AVIF", "image/heic": "HEIC", "image/svg+xml": "SVG",
    "video/mp4": "MP4", "video/quicktime": "MOV", "video/webm": "WebM", "application/pdf": "PDF",
};

/** "JPEG", "WebP", "PDF": a file type as people write it. */
export const formatName = (mimeType: string) => FORMATS[mimeType] ?? mimeType.split("/").at(-1)?.toUpperCase() ?? "file";

/** Why Instagram would turn a file down, or null when it takes it as far as can be told from its first bytes. */
export function instagramReason(file: Pick<LinkFile, "kind" | "mimeType" | "width" | "height" | "sizeBytes">): string | null {
    if (file.kind === "document") return "Instagram takes pictures and videos only.";
    if (file.kind === "video") {
        // A video's length is not known from its start, so only its format is judged.
        return instagramVideoFit({ mimeType: file.mimeType, durationSeconds: null }).ok ? null : `Instagram takes MP4 and MOV videos, and this is ${formatName(file.mimeType)}.`;
    }
    if (file.mimeType !== "image/jpeg") return `Instagram only takes JPEG pictures, and this is ${formatName(file.mimeType)}.`;
    if (!file.width || !file.height) return null;
    const fit = instagramFit({ width: file.width, height: file.height, sizeBytes: file.sizeBytes ?? 0 });
    return fit.ok ? null : `Instagram would not take it: ${fit.message.charAt(0).toLowerCase()}${fit.message.slice(1)}.`;
}
