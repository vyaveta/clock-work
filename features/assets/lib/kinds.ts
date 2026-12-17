/**
 * The kinds of file an asset can be, and how a file's first bytes tell what it really is. The name a file has and
 * the type the browser reports are only hints: they are never taken on trust where it matters.
 */

export type AssetKind = "image" | "video" | "document";
export const ASSET_KINDS: AssetKind[] = ["image", "video", "document"];

export const KIND_TITLES: Record<AssetKind, string> = { image: "Pictures", video: "Videos", document: "Documents" };

/** "1 picture", "3 videos". */
export const countOf = (kind: AssetKind, count: number) => {
    const noun = kind === "image" ? "picture" : kind;
    return `${count} ${count === 1 ? noun : `${noun}s`}`;
};

export type FileFormat = { kind: AssetKind; mimeType: string; extension: string };

export const JPEG: FileFormat = { kind: "image", mimeType: "image/jpeg", extension: "jpg" };
const MP4: FileFormat = { kind: "video", mimeType: "video/mp4", extension: "mp4" };
const MOV: FileFormat = { kind: "video", mimeType: "video/quicktime", extension: "mov" };
const WEBM: FileFormat = { kind: "video", mimeType: "video/webm", extension: "webm" };
const PDF: FileFormat = { kind: "document", mimeType: "application/pdf", extension: "pdf" };
const DOC: FileFormat = { kind: "document", mimeType: "application/msword", extension: "doc" };
const DOCX: FileFormat = { kind: "document", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", extension: "docx" };
const TXT: FileFormat = { kind: "document", mimeType: "text/plain", extension: "txt" };

const EXTENSIONS: Record<string, string> = Object.fromEntries([JPEG, MP4, MOV, WEBM, PDF, DOC, DOCX, TXT].map((format) => [format.mimeType, format.extension]));

/** "jpg", "mp4", "pdf"… for a stored type; "file" for one that is not known. */
export const extensionOf = (mimeType: string) => EXTENSIONS[mimeType] ?? "file";

/** What a browser is told the file is. Plain text says which letters it is written in. */
export const contentTypeOf = (mimeType: string) => (mimeType === "text/plain" ? "text/plain; charset=utf-8" : mimeType);

const ascii = (bytes: Uint8Array, from: number, to: number) => {
    let text = "";
    for (let index = from; index < Math.min(to, bytes.length); index++) text += String.fromCharCode(bytes[index]);
    return text;
};

/** Pictures and audio that share MP4's wrapper: not videos. */
const NOT_VIDEO_BRANDS = new Set(["heic", "heix", "heim", "heis", "hevm", "hevs", "mif1", "msf1", "avif", "avis", "crx ", "M4A ", "M4B ", "M4P "]);

/** MP4, MOV and WebM, by the bytes at the start of the file. */
export function sniffVideo(bytes: Uint8Array): FileFormat | null {
    if (bytes.length >= 12 && ascii(bytes, 4, 8) === "ftyp") {
        const brand = ascii(bytes, 8, 12);
        if (NOT_VIDEO_BRANDS.has(brand)) return null;
        return brand === "qt  " ? MOV : MP4;
    }
    // WebM and Matroska share a header; only WebM names itself in it.
    if (bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
        return ascii(bytes, 0, 64).includes("webm") ? WEBM : null;
    }
    return null;
}

/** Control characters nobody writes in a text: everything below a space except tab, line breaks and form feed, and DEL. */
const isControl = (byte: number) => (byte < 0x20 && byte !== 0x09 && byte !== 0x0a && byte !== 0x0c && byte !== 0x0d) || byte === 0x7f;

/** Plain text: no control characters (a zero byte is one), and valid UTF-8 as far as the first few thousand bytes go. */
function looksLikeText(bytes: Uint8Array) {
    const head = bytes.subarray(0, 8192);
    if (head.some(isControl)) return false;
    try {
        // `stream` lets a character that is cut off by the end of the sample pass.
        new TextDecoder("utf-8", { fatal: true }).decode(head, { stream: true });
        return true;
    } catch {
        return false;
    }
}

/** PDF, Word (.doc, .docx) and text files. A Word file must also be named like one, since other files share its wrapper. */
export function sniffDocument(bytes: Uint8Array, fileName: string): FileFormat | null {
    const extension = /\.([a-z0-9]+)$/i.exec(fileName.trim())?.[1]?.toLowerCase() ?? "";
    if (ascii(bytes, 0, 5) === "%PDF-") return PDF;
    if (bytes.length >= 8 && [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1].every((byte, index) => bytes[index] === byte)) return extension === "doc" ? DOC : null;
    if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) return extension === "docx" ? DOCX : null;
    if (extension === "txt" && bytes.length > 0 && looksLikeText(bytes)) return TXT;
    return null;
}

const PICTURE_NAME = /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/i;
const VIDEO_NAME = /\.(mp4|m4v|mov|webm)$/i;
const DOCUMENT_NAME = /\.(pdf|docx?|txt)$/i;
const VIDEO_TYPES = new Set(["video/mp4", "video/quicktime", "video/webm", "video/x-m4v"]);
const DOCUMENT_TYPES = new Set(["application/pdf", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "text/plain"]);

/** What a file chosen in the browser looks like, from its type and name. The server looks at the bytes. */
export function kindOfFile(file: { name: string; type: string }): AssetKind | null {
    if (file.type.startsWith("image/") || PICTURE_NAME.test(file.name)) return "image";
    if (VIDEO_TYPES.has(file.type) || VIDEO_NAME.test(file.name)) return "video";
    if (DOCUMENT_TYPES.has(file.type) || DOCUMENT_NAME.test(file.name)) return "document";
    return null;
}

/** For the file chooser. */
export const ACCEPTED_FILES = "image/*,video/mp4,video/quicktime,video/webm,.mp4,.m4v,.mov,.webm,application/pdf,.pdf,.doc,.docx,.txt,text/plain";
