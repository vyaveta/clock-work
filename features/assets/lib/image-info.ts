/** What can be read from a picture's first bytes, and Instagram's rules for a photo. */

export type Size = { width: number; height: number };

/** Width and height of a JPEG, read from its header. Null when the bytes are not a JPEG that can be read. */
export function readJpegSize(bytes: Uint8Array): Size | null {
    if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
    let offset = 2;
    while (offset < bytes.length) {
        // A segment starts with 0xFF, and extra 0xFF bytes before the marker are padding.
        if (bytes[offset] !== 0xff) return null;
        while (bytes[offset] === 0xff) offset++;
        const marker = bytes[offset++];
        if (marker === undefined) return null;
        // No length: the start of the image, restart markers and TEM.
        if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
        // The end, or the pixels, before any frame header said how big the picture is.
        if (marker === 0xd9 || marker === 0xda) return null;
        if (offset + 2 > bytes.length) return null;
        const length = (bytes[offset] << 8) | bytes[offset + 1];
        if (length < 2) return null;
        // A frame header (SOF0 to SOF15, except the three markers in that range that are not frames).
        if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
            if (length < 7 || offset + 7 > bytes.length) return null;
            const height = (bytes[offset + 3] << 8) | bytes[offset + 4];
            const width = (bytes[offset + 5] << 8) | bytes[offset + 6];
            return width > 0 && height > 0 ? { width, height } : null;
        }
        offset += length;
    }
    return null;
}

const ascii = (bytes: Uint8Array, from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
const u16le = (bytes: Uint8Array, at: number) => bytes[at] | (bytes[at + 1] << 8);
const u24le = (bytes: Uint8Array, at: number) => bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16);
const u32be = (bytes: Uint8Array, at: number) => ((bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]) >>> 0;

const sized = (width: number, height: number): Size | null => (width > 0 && height > 0 ? { width, height } : null);

/** WebP comes in three shapes, each with its size in another place. */
function readWebpSize(bytes: Uint8Array): Size | null {
    if (bytes.length < 30) return null;
    const chunk = ascii(bytes, 12, 16);
    if (chunk === "VP8X") return sized(u24le(bytes, 24) + 1, u24le(bytes, 27) + 1);
    if (chunk === "VP8 ") return sized(u16le(bytes, 26) & 0x3fff, u16le(bytes, 28) & 0x3fff);
    if (chunk === "VP8L" && bytes[20] === 0x2f) {
        const bits = u16le(bytes, 21) | (bytes[23] << 16) | (bytes[24] << 24);
        return sized((bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1);
    }
    return null;
}

/** AVIF and HEIC: the largest size named in the header. The smaller ones are its thumbnail and the tiles it is made of. */
function readHeifSize(bytes: Uint8Array): Size | null {
    let largest: Size | null = null;
    const end = Math.min(bytes.length, 65_536) - 16;
    for (let at = 0; at < end; at++) {
        // An "ispe" box: its name, four bytes that are not needed, then the width and the height.
        if (bytes[at] !== 0x69 || ascii(bytes, at, at + 4) !== "ispe") continue;
        const found = sized(u32be(bytes, at + 8), u32be(bytes, at + 12));
        if (found && (!largest || found.width * found.height > largest.width * largest.height)) largest = found;
    }
    return largest;
}

const AVIF_BRANDS = new Set(["avif", "avis"]);
const HEIC_BRANDS = new Set(["heic", "heix", "heim", "heis", "hevc", "hevm", "hevs", "mif1", "msf1"]);

export type PictureInfo = { mimeType: string; size: Size | null };

/** What kind of picture the bytes at the start of a file are, and its size when that says so. Null when it is not a picture. */
export function readPicture(bytes: Uint8Array): PictureInfo | null {
    if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { mimeType: "image/jpeg", size: readJpegSize(bytes) };
    if (bytes.length >= 24 && bytes[0] === 0x89 && ascii(bytes, 1, 8) === "PNG\r\n\u001a\n") return { mimeType: "image/png", size: sized(u32be(bytes, 16), u32be(bytes, 20)) };
    if (bytes.length >= 10 && /^GIF8[79]a$/.test(ascii(bytes, 0, 6))) return { mimeType: "image/gif", size: sized(u16le(bytes, 6), u16le(bytes, 8)) };
    if (bytes.length >= 16 && ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 12) === "WEBP") return { mimeType: "image/webp", size: readWebpSize(bytes) };
    if (bytes.length >= 12 && ascii(bytes, 4, 8) === "ftyp") {
        const brand = ascii(bytes, 8, 12);
        if (AVIF_BRANDS.has(brand)) return { mimeType: "image/avif", size: readHeifSize(bytes) };
        if (HEIC_BRANDS.has(brand)) return { mimeType: "image/heic", size: readHeifSize(bytes) };
    }
    // An SVG drawing is text. It has no size in pixels.
    if (/^\s*(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)?(?:<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(new TextDecoder().decode(bytes.subarray(0, 2048)))) return { mimeType: "image/svg+xml", size: null };
    return null;
}

/** Instagram's rules for a feed photo: a JPEG under 8 MB, at least 320 pixels wide, from 4:5 (tall) to 1.91:1 (wide). */
export const INSTAGRAM_PHOTO = { minRatio: 4 / 5, maxRatio: 1.91, maxBytes: 8 * 1024 * 1024, minWidth: 320 };

export type Fit = { ok: true } | { ok: false; reason: "tall" | "wide" | "small" | "big" | "format" | "short"; message: string };

/** Instagram's rules for a Reel: an MP4 or MOV file, at least 3 seconds long. (Ours are never over the 90 seconds it allows.) */
export const INSTAGRAM_REEL = { minSeconds: 3, formats: ["video/mp4", "video/quicktime"] };

/** Whether Instagram would take a video as a Reel, and if not, why. */
export function instagramVideoFit(video: { mimeType: string; durationSeconds: number | null }): Fit {
    if (!INSTAGRAM_REEL.formats.includes(video.mimeType)) return { ok: false, reason: "format", message: "Not MP4 or MOV" };
    if (video.durationSeconds !== null && video.durationSeconds < INSTAGRAM_REEL.minSeconds) return { ok: false, reason: "short", message: "Under 3 seconds" };
    return { ok: true };
}

/** Whether Instagram would take a JPEG of this size as a photo post, and if not, why. */
export function instagramFit(image: Size & { sizeBytes: number }): Fit {
    const { minRatio, maxRatio, maxBytes, minWidth } = INSTAGRAM_PHOTO;
    const ratio = image.width / image.height;
    if (image.sizeBytes > maxBytes) return { ok: false, reason: "big", message: "Over Instagram's 8 MB limit" };
    if (image.width < minWidth) return { ok: false, reason: "small", message: `Under ${minWidth} pixels wide` };
    // A hair of tolerance, so 1080 x 1350 and 1080 x 566 pass.
    if (ratio < minRatio - 0.001) return { ok: false, reason: "tall", message: "Taller than 4:5" };
    if (ratio > maxRatio + 0.001) return { ok: false, reason: "wide", message: "Wider than 1.91:1" };
    return { ok: true };
}
