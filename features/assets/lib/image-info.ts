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
