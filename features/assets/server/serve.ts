import "server-only";
import { contentTypeOf, extensionOf } from "../lib/kinds";
import type { AssetFile } from "./store";

/**
 * Sends an asset's file, whole or in a range. A video player asks for ranges to start playing and to jump around
 * in a video, and so do services that download a video from a link.
 */

export type Range = { start: number; end: number };

/**
 * One byte range: "bytes=0-99", "bytes=100-" (to the end) or "bytes=-500" (the last 500). Null when there is no
 * range, or one that is not understood, which means the whole file is sent; "unsatisfiable" for a range that starts
 * after the end.
 */
export function parseRange(header: string | null, size: number): Range | "unsatisfiable" | null {
    if (!header) return null;
    const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
    if (!match) return null;
    const [, from, to] = match;
    if (!from && !to) return null;
    if (!from) {
        const length = Number(to);
        return length > 0 ? { start: Math.max(0, size - length), end: size - 1 } : "unsatisfiable";
    }
    const start = Number(from);
    // A range that ends before it starts is not valid, and is ignored.
    if (to && Number(to) < start) return null;
    if (start >= size) return "unsatisfiable";
    return { start, end: to ? Math.min(Number(to), size - 1) : size - 1 };
}

/** "Resume.pdf": the name, with the file's extension when it does not already end with it. */
export function downloadName(file: Pick<AssetFile, "name" | "mimeType">) {
    const extension = extensionOf(file.mimeType);
    const clean = file.name.replace(/[\u0000-\u001f\u007f"\\/:*?<>|]+/g, "_").trim() || "file";
    return clean.toLowerCase().endsWith(`.${extension}`) ? clean : `${clean}.${extension}`;
}

/** For the `filename*` part of a download header: what `encodeURIComponent` leaves out, but that header must not carry. */
const encodeRfc5987 = (name: string) => encodeURIComponent(name).replace(/['()*]/g, (letter) => `%${letter.charCodeAt(0).toString(16).toUpperCase()}`);

export function serveAsset(
    request: Request,
    file: AssetFile,
    options: { cache: string; /** Saved to disk instead of shown, as documents always are. */ download?: boolean },
): Response {
    const range = parseRange(request.headers.get("range"), file.size);
    const headers = new Headers({
        "Content-Type": contentTypeOf(file.mimeType),
        "Accept-Ranges": "bytes",
        "Cache-Control": options.cache,
        "X-Content-Type-Options": "nosniff",
    });
    if (options.download) {
        const name = downloadName(file);
        headers.set("Content-Disposition", `attachment; filename="${name.replace(/[^\x20-\x7e]/g, "_")}"; filename*=UTF-8''${encodeRfc5987(name)}`);
    }
    if (range === "unsatisfiable") {
        headers.set("Content-Range", `bytes */${file.size}`);
        return new Response(null, { status: 416, headers });
    }

    const { start, end } = range ?? { start: 0, end: file.size - 1 };
    headers.set("Content-Length", String(end - start + 1));
    if (range) headers.set("Content-Range", `bytes ${start}-${end}/${file.size}`);
    const status = range ? 206 : 200;
    if (request.method === "HEAD") return new Response(null, { status, headers });
    return new Response(file.read(start, end) as BodyInit, { status, headers });
}
