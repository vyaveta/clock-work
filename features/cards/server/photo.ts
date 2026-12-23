import "server-only";
import { SafeFetchError, UnsafeUrlError, safeFetch } from "@/lib/safe-fetch";
import { readPicture } from "@/features/assets/lib/image-info";
import { directLink } from "@/features/assets/lib/links";
import { formatName, webPageReason } from "@/features/assets/server/link-check";
import { readAssetLink } from "@/features/assets/server/public-link";
import type { PhotoFit } from "../lib/card";
import { loadSharp } from "./image-library";

/**
 * The picture behind a card's words, from wherever the person keeps it. The link is typed by them (or comes from an
 * earlier step), so it is only ever opened through the fetch that keeps out of this server's own network, and the file
 * is looked at before it is decoded. A picture from the Assets page is read from where it is stored instead.
 */

const MAX_PHOTO_BYTES = 15 * 1024 * 1024;
/** 50 megapixels: more than phones take, and less than what would use up the server's memory. */
const MAX_PIXELS = 50_000_000;
const TIMEOUT_MS = 12_000;
/** Formats that can be drawn. HEIC (iPhone photos) needs a licensed decoder, and an SVG can point at other files. */
const DRAWABLE = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"]);

/** Why the picture can't be used, in words meant for the person. `transient`: it may work on a later try. */
export class CardPhotoError extends Error {
    constructor(message: string, readonly transient = false, cause?: unknown) {
        super(message, { cause });
        this.name = "CardPhotoError";
    }
}

async function download(link: string) {
    try {
        const { body, ...rest } = await safeFetch(directLink(link), {
            maxBytes: MAX_PHOTO_BYTES,
            timeoutMs: TIMEOUT_MS,
            headers: { "user-agent": "Mozilla/5.0 (compatible; ClockWork/1.0)", accept: "image/jpeg,image/png,image/webp,image/*;q=0.8,*/*;q=0.5" },
        });
        if (!readPicture(body)) throw new CardPhotoError(webPageReason({ body, ...rest }) ?? "The link does not lead to a picture.");
        return body;
    } catch (error) {
        if (error instanceof UnsafeUrlError) throw new CardPhotoError(`${error.message} The picture must be at an address on the internet.`);
        if (error instanceof SafeFetchError) {
            const refused = error.status === 401 || error.status === 403;
            throw new CardPhotoError(refused ? `${error.message} The picture must open for anyone, without signing in.` : error.message, error.transient, error);
        }
        throw error;
    }
}

/** A picture from the Assets page, by the link a step gave for it. Null when the link is not one of those. */
async function fromAssets(link: string, mayBeOld: boolean) {
    const asset = readAssetLink(link);
    if (!asset) return null;
    if (asset.expired && !mayBeOld) throw new CardPhotoError("This link to a picture on your Assets page has stopped working. Take a new one from an Assets step.");
    // Loaded only when it is needed: it opens the files' database, and most cards have nothing there.
    const { getAssetFile } = await import("@/features/assets/server/store");
    const file = await getAssetFile(asset.id);
    if (!file) throw new CardPhotoError("This picture is no longer on your Assets page.");
    if (file.kind !== "image") throw new CardPhotoError(`This is a ${file.kind}, and a card needs a picture.`);
    return Buffer.from(await new Response(file.read(0, file.size - 1) as BodyInit).arrayBuffer());
}

export type PhotoSize = { width: number; height: number; fit: PhotoFit };

/**
 * The picture in the card's own size, as plain red, green and blue. `mayBeOld`: a link to the Assets page may have
 * stopped working since the card was made.
 */
export async function loadPhoto(link: string, { width, height, fit }: PhotoSize, mayBeOld = false): Promise<Buffer> {
    const bytes = await fromAssets(link, mayBeOld) ?? await download(link);
    const mimeType = readPicture(bytes)?.mimeType ?? "";
    if (!DRAWABLE.has(mimeType)) throw new CardPhotoError(`${mimeType ? formatName(mimeType) : "These"} pictures can't be drawn on a card. Use a JPEG, PNG or WebP.`);
    const sharp = await loadSharp();
    try {
        // Turned the way the camera was held; see-through parts become white.
        const upright = await sharp(bytes, { limitInputPixels: MAX_PIXELS, failOn: "error" }).rotate().flatten({ background: "#ffffff" }).toColourspace("srgb")
            .resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true }).png({ compressionLevel: 1 }).toBuffer();
        // "attention" keeps the part of the picture people look at: faces, bright colours, detail.
        const filled = sharp(upright).resize(width, height, { fit: "cover", position: "attention" });
        if (fit === "fill") return await filled.removeAlpha().raw().toBuffer();
        const whole = await sharp(upright).resize(width, height, { fit: "inside" }).toBuffer();
        const behind = await filled.blur(38).modulate({ brightness: 0.78 }).toBuffer();
        return await sharp(behind).composite([{ input: whole, gravity: "centre" }]).removeAlpha().raw().toBuffer();
    } catch (error) {
        throw new CardPhotoError("The picture could not be read. It may be damaged, or larger than 50 megapixels.", false, error);
    }
}

/** Hills at sunset, for the preview of a card whose picture is only known when the workflow runs. */
export async function samplePhoto({ width, height }: Pick<PhotoSize, "width" | "height">): Promise<Buffer> {
    const sharp = await loadSharp();
    const y = (part: number) => Math.round(height * part);
    const x = (part: number) => Math.round(width * part);
    const hills = (from: number, mid: number, to: number, color: string) => `<path fill="${color}" d="M0 ${y(from)}C${x(0.25)} ${y(mid)} ${x(0.4)} ${y(from)} ${x(0.6)} ${y(mid + 0.03)}S${x(0.9)} ${y(to)} ${width} ${y(to - 0.02)}V${height}H0Z"/>`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#3b4a8f"/><stop offset=".45" stop-color="#e58a76"/><stop offset=".7" stop-color="#ffd9a0"/></linearGradient></defs>
<rect width="100%" height="100%" fill="url(#sky)"/><circle cx="${x(0.68)}" cy="${y(0.46)}" r="${Math.round(Math.min(width, height) * 0.09)}" fill="#fff1cf"/>${hills(0.6, 0.5, 0.58, "#a8627a")}${hills(0.68, 0.72, 0.62, "#6b4668")}${hills(0.84, 0.74, 0.82, "#33304f")}</svg>`;
    return sharp(Buffer.from(svg)).removeAlpha().raw().toBuffer();
}
