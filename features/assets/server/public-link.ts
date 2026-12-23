import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { isPublicUrl } from "@/features/files/lib/app-url";
import { extensionOf } from "../lib/kinds";

/**
 * Links to an asset that a service on the internet can open, such as Instagram, which downloads a picture or a video
 * from a link. The signature covers the asset and the moment the link stops working; without a good one nothing is
 * served. See documentation/ASSETS_AND_APIFY_NODES.md.
 */

/**
 * Eight days: a Delay or an Approval step can wait up to seven between the step that picks an asset and the
 * one that posts it, and the link has to still work then. The link is long and signed, so it can't be guessed.
 */
export const LINK_LIFETIME_MS = 8 * 24 * 60 * 60 * 1000;

/** The address the app runs at, without a slash at the end, or an empty string when it is not set. */
export const appUrl = () => process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "") ?? "";

/** True when the app is on an https address on the internet, so a link to an asset can be opened from outside. */
export const linksReachInternet = () => isPublicUrl(appUrl());

const signingKey = () => {
    const secret = process.env.CREDENTIAL_ENCRYPTION_KEY || process.env.BETTER_AUTH_SECRET;
    if (!secret) throw new Error("CREDENTIAL_ENCRYPTION_KEY or BETTER_AUTH_SECRET must be set");
    // A different label from the uploaded files' links, so one kind of link never opens the other's route. Not renamed
    // with the page: the links are made for the asset's whole lifetime and a new label would break the ones out there.
    return createHash("sha256").update(`library-image-link:${secret}`).digest();
};

const sign = (id: string, expires: number) => createHmac("sha256", signingKey()).update(`${id}.${expires}`).digest("base64url");

/** True when the address of the app is known, so a link can be made at all. Check before anything is used up. */
export const canMakeLinks = () => Boolean(appUrl());

/** A link to an asset, and when it stops working. The name's ending tells a downloader what the file is. */
export function signedAssetLink(id: string, name: string, mimeType = "image/jpeg", ttlMs = LINK_LIFETIME_MS) {
    const base = appUrl();
    if (!base) throw new Error("NEXT_PUBLIC_APP_URL must be set to the address Clock Work runs at, so an asset can have a link.");
    const expires = Date.now() + ttlMs;
    const stem = name.replace(/\.[A-Za-z0-9]{1,5}$/, "").replace(/[^\w.\-]+/g, "_").replace(/^[_.]+|[_.]+$/g, "").slice(0, 60) || "asset";
    const file = `${encodeURIComponent(stem)}.${extensionOf(mimeType)}`;
    return { url: `${base}/api/assets/public/${id}/${expires}/${sign(id, expires)}/${file}`, expiresAt: new Date(expires) };
}

export const libraryAssetLink = (id: string, name: string, mimeType?: string, ttlMs?: number) => signedAssetLink(id, name, mimeType, ttlMs).url;

/** The asset that a link made here leads to, and whether its time is over. Null for any other address. */
export function readAssetLink(link: string): { id: string; expired: boolean } | null {
    const start = `${appUrl()}/api/assets/public/`;
    if (!appUrl() || !link.startsWith(start)) return null;
    const [id, expires, signature = ""] = link.slice(start.length).split("/");
    return hasSignature(id, Number(expires), signature) ? { id, expired: Number(expires) < Date.now() } : null;
}

export function verifyLibraryAssetLink(id: string, expires: string, signature: string) {
    const expiresAt = Number(expires);
    return Number.isFinite(expiresAt) && expiresAt >= Date.now() && hasSignature(id, expiresAt, signature);
}

function hasSignature(id: string, expiresAt: number, signature: string) {
    const expected = Buffer.from(sign(id, expiresAt));
    const given = Buffer.from(signature);
    return expected.length === given.length && timingSafeEqual(expected, given);
}
