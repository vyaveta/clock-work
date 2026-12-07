import "server-only";
import { createHmac } from "node:crypto";
import prisma from "@/lib/db";
import { decrypt } from "@/lib/encryption";

/**
 * Meta Graph API helpers shared by the Facebook and Instagram nodes.
 *
 * Meta charges nothing for these calls. What it does require is a Meta app (free) whose
 * App ID and secret are in META_APP_ID and META_APP_SECRET. While that app is in
 * development mode only people with a role on it can connect; App Review (also free)
 * opens it to everyone.
 */

export const GRAPH_VERSION = process.env.META_GRAPH_VERSION || "v26.0";
const GRAPH_URL = `https://graph.facebook.com/${GRAPH_VERSION}`;

/** Everything both nodes need: list Pages, post to them, and publish to linked Instagram accounts. */
export const META_SCOPES = [
    "pages_show_list",
    "pages_read_engagement",
    "pages_manage_posts",
    "instagram_basic",
    "instagram_content_publish",
    "business_management",
];

export function metaAppConfig() {
    const appId = process.env.META_APP_ID;
    const appSecret = process.env.META_APP_SECRET;
    if (!appId || !appSecret) return null;
    // Apps that use "Facebook Login for Business" pick permissions with a configuration id instead of scopes.
    return { appId, appSecret, configId: process.env.META_LOGIN_CONFIG_ID || undefined };
}

type GraphErrorBody = {
    message?: string;
    code?: number;
    error_subcode?: number;
    error_user_msg?: string;
};

export class MetaApiError extends Error {
    constructor(message: string, readonly code?: number, readonly subcode?: number) {
        super(message);
        this.name = "MetaApiError";
    }
}

/** Graph API errors, reworded so the person running the workflow knows what to do. */
function explain(error: GraphErrorBody) {
    const { code, error_subcode: subcode } = error;
    const detail = error.error_user_msg || error.message || "";
    switch (subcode) {
        case 2207003:
        case 2207052:
            return "Instagram could not download the media. The link must be public (not behind a login) and point straight to the file.";
        case 2207004:
            return "The image is too large for Instagram. Use one under 8 MB.";
        case 2207005:
            return "Instagram only accepts JPEG images for photo posts.";
        case 2207008:
            return "Instagram's upload expired before it was published. Run the workflow again.";
        case 2207009:
            return "Instagram rejected the image's shape. Use an aspect ratio between 4:5 (portrait) and 1.91:1 (landscape).";
        case 2207026:
            return "Instagram cannot use this video. Reels must be MP4 or MOV (H.264), 3 to 90 seconds long.";
        case 2207042:
            return "This Instagram account reached its limit of 100 posts published through the API in 24 hours.";
    }
    if (code === 190) return "Facebook access for this account has expired or was removed. Open the node and press Reconnect.";
    if (code === 4 || code === 17 || code === 32 || code === 613) return "Meta's rate limit was reached. Wait a while, then run the workflow again.";
    if (code === 368) return "Facebook blocked this post because it looks like spam or breaks its rules.";
    if (code === 506) return "Facebook rejected a duplicate: this Page already has a post with exactly the same text.";
    if (code === 10 || (code !== undefined && code >= 200 && code < 300)) {
        return `Meta did not allow this. Open the node, press Reconnect and allow every permission it asks for.${detail ? ` (${detail})` : ""}`;
    }
    return detail || "Meta returned an error without a message.";
}

/** Proves the token was sent by this app; required when "Require app secret" is on. */
const appSecretProof = (token: string) => {
    const secret = process.env.META_APP_SECRET;
    return secret ? createHmac("sha256", secret).update(token).digest("hex") : undefined;
};

type GraphOptions = {
    token?: string;
    method?: "GET" | "POST" | "DELETE";
    params?: Record<string, string | number | boolean | undefined>;
    /** Multipart body, for uploading a file. */
    form?: FormData;
    timeoutMs?: number;
};

export async function graph<T>(path: string, { token, method = "GET", params = {}, form, timeoutMs = 30_000 }: GraphOptions = {}): Promise<T> {
    const url = new URL(`${GRAPH_URL}/${path.replace(/^\//, "")}`);
    const values: Record<string, string> = {};
    for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== "") values[key] = String(value);
    if (token) {
        values.access_token = token;
        const proof = appSecretProof(token);
        if (proof) values.appsecret_proof = proof;
    }

    let body: BodyInit | undefined;
    if (method === "GET") {
        for (const [key, value] of Object.entries(values)) url.searchParams.set(key, value);
    } else if (form) {
        for (const [key, value] of Object.entries(values)) form.set(key, value);
        body = form;
    } else {
        body = new URLSearchParams(values);
    }

    let response: Response;
    try {
        response = await fetch(url, { method, body, signal: AbortSignal.timeout(timeoutMs), cache: "no-store" });
    } catch (error) {
        const reason = error instanceof Error && error.name === "TimeoutError" ? "it did not answer in time" : "the network request failed";
        throw new MetaApiError(`Could not reach Meta: ${reason}.`);
    }
    const result = await response.json().catch(() => null) as (T & { error?: GraphErrorBody }) | null;
    if (!response.ok || !result || result.error) {
        const error = result?.error ?? { message: `Meta answered with HTTP ${response.status}.` };
        throw new MetaApiError(explain(error), error.code, error.error_subcode);
    }
    return result;
}

/** Follows "paging.next" links, up to a sensible number of pages. */
export async function graphList<T>(path: string, options: GraphOptions): Promise<T[]> {
    const items: T[] = [];
    let after: string | undefined;
    for (let page = 0; page < 10; page++) {
        const result = await graph<{ data: T[]; paging?: { next?: string; cursors?: { after?: string } } }>(path, {
            ...options,
            params: { ...options.params, after },
        });
        items.push(...result.data);
        after = result.paging?.next ? result.paging.cursors?.after : undefined;
        if (!after) break;
    }
    return items;
}

const NOT_CONNECTED = "This account is no longer connected to Clock Work. Open the node, press Connect, and choose it again.";

/** A connected Page with its decrypted token. Only call this inside the step that uses the token. */
export async function getPageWithToken(userId: string, pageId: string) {
    const page = await prisma.metaPage.findUnique({ where: { userId_pageId: { userId, pageId } } });
    if (!page) throw new MetaApiError(NOT_CONNECTED);
    return { ...page, accessToken: decrypt(page.accessToken) };
}

/** The Page an Instagram account is linked to, with the Page token used to publish. */
export async function getInstagramWithToken(userId: string, instagramId: string) {
    const page = await prisma.metaPage.findFirst({ where: { userId, instagramId } });
    if (!page) throw new MetaApiError(NOT_CONNECTED);
    return { ...page, accessToken: decrypt(page.accessToken) };
}
