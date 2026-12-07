import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

/**
 * Short-lived public links to uploaded images. Instagram cannot receive file bytes:
 * it downloads the image from a URL, so an uploaded file needs a link it can reach.
 * The signature covers the file id and expiry; nothing else is readable without it.
 */

const appUrl = () => process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "") ?? "";

/** True when NEXT_PUBLIC_APP_URL is an https address on the internet, not this computer. */
export function isPublicAppUrl() {
    try {
        const url = new URL(appUrl());
        const host = url.hostname;
        return url.protocol === "https:" && !["localhost", "127.0.0.1", "[::1]", "0.0.0.0"].includes(host) && !host.endsWith(".localhost");
    } catch {
        return false;
    }
}

const signingKey = () => {
    const secret = process.env.CREDENTIAL_ENCRYPTION_KEY || process.env.BETTER_AUTH_SECRET;
    if (!secret) throw new Error("CREDENTIAL_ENCRYPTION_KEY or BETTER_AUTH_SECRET must be set");
    return createHash("sha256").update(`public-file-link:${secret}`).digest();
};

const sign = (id: string, expires: number) => createHmac("sha256", signingKey()).update(`${id}.${expires}`).digest("base64url");

export function createPublicFileUrl(id: string, fileName: string, ttlMs = 60 * 60 * 1000) {
    if (!isPublicAppUrl()) {
        throw new Error("Uploaded images need Clock Work on a public https address (NEXT_PUBLIC_APP_URL). On localhost, use an image link instead.");
    }
    const expires = Date.now() + ttlMs;
    const name = encodeURIComponent(fileName.replace(/[^\w.\-]+/g, "_") || "image.jpg");
    return `${appUrl()}/api/files/public/${id}/${expires}/${sign(id, expires)}/${name}`;
}

export function verifyPublicFileLink(id: string, expires: string, signature: string) {
    const expiresAt = Number(expires);
    if (!Number.isFinite(expiresAt) || expiresAt < Date.now()) return false;
    const expected = Buffer.from(sign(id, expiresAt));
    const given = Buffer.from(signature);
    return expected.length === given.length && timingSafeEqual(expected, given);
}
