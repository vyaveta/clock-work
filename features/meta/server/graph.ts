import "server-only";
import { createHmac } from "node:crypto";
import prisma from "@/lib/db";
import { decrypt } from "@/lib/encryption";
import type { MetaPage } from "@/lib/generated/prisma/client";
import { readDetails } from "@/features/credentials/credential-types";

/**
 * Meta Graph API helpers shared by the Facebook and Instagram nodes.
 *
 * Meta charges nothing for these calls. What it does require is a Meta app (free). Each
 * person brings their own, saved as a "Meta app" credential: its App ID and App Secret.
 * While an app is in development mode only people with a role on it can connect, which
 * is enough for their own Pages; App Review (also free) opens it to everyone.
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

export type MetaApp = {
    credentialId: string;
    appId: string;
    appSecret: string;
    /** Apps that use "Facebook Login for Business" pick permissions with a configuration id instead of scopes. */
    configId?: string;
};

/** The user's own Meta app, from a credential they saved. Null if it is not theirs or not a Meta app. */
export async function getMetaApp(credentialId: string, userId: string): Promise<MetaApp | null> {
    const credential = await prisma.credential.findFirst({
        where: { id: credentialId, userId, type: "META_APP" },
        select: { id: true, value: true, details: true },
    });
    if (!credential) return null;
    const { appId, configId } = readDetails(credential.details);
    if (!appId) return null;
    return { credentialId: credential.id, appId, appSecret: decrypt(credential.value), configId };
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

type GraphOptions = {
    token?: string;
    /** The secret of the app that issued the token. It signs the call (appsecret_proof),
     *  which Meta requires when the app has "Require app secret" switched on. */
    appSecret?: string;
    method?: "GET" | "POST" | "DELETE";
    params?: Record<string, string | number | boolean | undefined>;
    /** Multipart body, for uploading a file. */
    form?: FormData;
    timeoutMs?: number;
};

export async function graph<T>(path: string, { token, appSecret, method = "GET", params = {}, form, timeoutMs = 30_000 }: GraphOptions = {}): Promise<T> {
    const url = new URL(`${GRAPH_URL}/${path.replace(/^\//, "")}`);
    const values: Record<string, string> = {};
    for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== "") values[key] = String(value);
    if (token) {
        values.access_token = token;
        if (appSecret) values.appsecret_proof = createHmac("sha256", appSecret).update(token).digest("hex");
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

export type MetaAppCheck =
    | { ok: true; name: string | null }
    | { ok: false; field: "appId" | "appSecret" | null; message: string };

/**
 * Asks Meta whether an App ID and App Secret belong together, and for the app's name.
 * Nothing is created or changed, and it costs nothing.
 */
export async function checkMetaApp(appId: string, appSecret: string): Promise<MetaAppCheck> {
    let appToken: string;
    try {
        const result = await graph<{ access_token: string }>("oauth/access_token", {
            params: { client_id: appId, client_secret: appSecret, grant_type: "client_credentials" },
            timeoutMs: 15_000,
        });
        appToken = result.access_token;
    } catch (error) {
        if (!(error instanceof MetaApiError) || error.code === undefined) {
            return { ok: false, field: null, message: "Meta could not be reached to check this app. Try again in a moment." };
        }
        const detail = error.message.toLowerCase();
        if (error.code === 101 || detail.includes("application id") || detail.includes("invalid client_id")) {
            return { ok: false, field: "appId", message: "Meta has no app with this App ID. Copy it from App settings > Basic in your app's dashboard." };
        }
        if (detail.includes("secret")) {
            return { ok: false, field: "appSecret", message: "This App Secret does not belong to that app. In App settings > Basic, press Show next to App Secret and copy it again." };
        }
        return { ok: false, field: null, message: `Meta did not accept this App ID and App Secret: ${error.message}` };
    }
    // The name only makes the credential easier to recognise; the pair is already proven.
    const app = await graph<{ name?: string }>(appId, { token: appToken, params: { fields: "name" }, timeoutMs: 15_000 })
        .catch(() => ({ name: undefined }));
    return { ok: true, name: app.name?.trim() || null };
}

const NOT_CONNECTED = "This account is no longer connected to Clock Work. Open the step, press Connect, and choose it again.";
const APP_REMOVED = "The Meta app this step used was deleted from Credentials, which disconnected its Pages. Open the step, choose your Meta app and press Connect.";

/** Why a connected account was not found: its Meta app credential was deleted, or it was disconnected. */
async function notConnected(userId: string, credentialId?: string) {
    const app = credentialId ? await prisma.credential.findFirst({ where: { id: credentialId, userId }, select: { id: true } }) : true;
    return new MetaApiError(app ? NOT_CONNECTED : APP_REMOVED);
}

/** Page fields plus the secrets for calling Meta: the Page token, and the secret of the app that issued it. */
const withSecrets = ({ credential, ...page }: MetaPage & { credential: { value: string } }) =>
    ({ ...page, accessToken: decrypt(page.accessToken), appSecret: decrypt(credential.value) });

/**
 * A connected Page with its decrypted token. Only call this inside the step that uses the token.
 * Without a credential id (steps saved before Meta apps were credentials) any connection of the Page is used.
 */
export async function getPageWithToken(userId: string, pageId: string, credentialId?: string) {
    const page = await prisma.metaPage.findFirst({
        where: { userId, pageId, ...(credentialId ? { credentialId } : {}) },
        include: { credential: { select: { value: true } } },
        orderBy: { updatedAt: "desc" },
    });
    if (!page) throw await notConnected(userId, credentialId);
    return withSecrets(page);
}

/** The Page an Instagram account is linked to, with the Page token used to publish. */
export async function getInstagramWithToken(userId: string, instagramId: string, credentialId?: string) {
    const page = await prisma.metaPage.findFirst({
        where: { userId, instagramId, ...(credentialId ? { credentialId } : {}) },
        include: { credential: { select: { value: true } } },
        orderBy: { updatedAt: "desc" },
    });
    if (!page) throw await notConnected(userId, credentialId);
    return withSecrets(page);
}
