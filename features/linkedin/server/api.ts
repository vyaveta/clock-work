import "server-only";
import prisma from "@/lib/db";
import { decrypt } from "@/lib/encryption";
import { readDetails } from "@/features/credentials/credential-types";

/**
 * LinkedIn calls for the "Post to LinkedIn" node.
 *
 * It uses the two products LinkedIn gives any developer app without review, at no cost:
 * "Share on LinkedIn" (post to your own profile) and "Sign In with LinkedIn using OpenID
 * Connect" (who connected). Each person brings their own app, saved as a "LinkedIn app"
 * credential. Posting as a company Page needs LinkedIn's review, so it is not supported.
 *
 * Posts go through /v2/ugcPosts and /v2/assets, which LinkedIn documents for "Share on
 * LinkedIn". They build a link's preview from the page and need no dated LinkedIn-Version
 * header, which the newer /rest/posts requires and which stops working about a year on.
 */

const API = "https://api.linkedin.com";
export const AUTHORIZE_URL = "https://www.linkedin.com/oauth/v2/authorization";
const TOKEN_URL = "https://www.linkedin.com/oauth/v2/accessToken";
export const SCOPES = ["openid", "profile", "w_member_social"];

export type LinkedInApp = { credentialId: string; clientId: string; clientSecret: string };

/** The user's own LinkedIn app, from a credential they saved. Null if it is not theirs or not a LinkedIn app. */
export async function getLinkedInApp(credentialId: string, userId: string): Promise<LinkedInApp | null> {
    const credential = await prisma.credential.findFirst({
        where: { id: credentialId, userId, type: "LINKEDIN_APP" },
        select: { id: true, value: true, details: true },
    });
    if (!credential) return null;
    const { appId } = readDetails(credential.details);
    return appId ? { credentialId: credential.id, clientId: appId, clientSecret: decrypt(credential.value) } : null;
}

export class LinkedInError extends Error {
    /** `status` is missing when LinkedIn never answered, so the request may or may not have arrived. */
    constructor(message: string, readonly status?: number) {
        super(message);
        this.name = "LinkedInError";
    }
}

type ErrorBody = { message?: string; error?: string; error_description?: string };

/** LinkedIn's errors, reworded so the person running the workflow knows what to do. */
function explain(status: number, body: ErrorBody | null) {
    const detail = body?.message || body?.error_description || body?.error || "";
    if (body?.error === "invalid_client") return "LinkedIn did not accept this Client ID and Client Secret. Open the credential, paste the secret again, then press Connect.";
    if (/duplicate/i.test(detail)) return "LinkedIn rejected this as a duplicate: you have already posted exactly this.";
    if (status === 401) return "LinkedIn no longer accepts this sign-in. Open the step and press Reconnect.";
    if (status === 403) return `LinkedIn did not allow this. Check that your LinkedIn app has the "Share on LinkedIn" product, then press Reconnect.${detail ? ` (${detail})` : ""}`;
    if (status === 429) return "LinkedIn's daily limit was reached (150 posts a day for each person). Try again tomorrow.";
    return detail ? `LinkedIn: ${detail}` : `LinkedIn answered with HTTP ${status}.`;
}

async function call(url: string, init: RequestInit, timeoutMs = 30_000) {
    let response: Response;
    try {
        response = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs), cache: "no-store" });
    } catch (error) {
        const reason = error instanceof Error && error.name === "TimeoutError" ? "it did not answer in time" : "the network request failed";
        throw new LinkedInError(`Could not reach LinkedIn: ${reason}.`);
    }
    if (!response.ok) throw new LinkedInError(explain(response.status, await response.json().catch(() => null) as ErrorBody | null), response.status);
    return response;
}

const jsonHeaders = (token: string) => ({ Authorization: `Bearer ${token}`, "X-Restli-Protocol-Version": "2.0.0", "Content-Type": "application/json" });

/** Swaps the code from the sign-in for an access token. */
export async function exchangeCode(app: LinkedInApp, code: string, redirectUri: string) {
    const response = await call(TOKEN_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "authorization_code", code, client_id: app.clientId, client_secret: app.clientSecret, redirect_uri: redirectUri }),
    });
    return await response.json() as { access_token: string; expires_in?: number; scope?: string };
}

/** Who signed in. `sub` is their id within this app. */
export async function getProfile(token: string) {
    const response = await call(`${API}/v2/userinfo`, { headers: { Authorization: `Bearer ${token}` } });
    return await response.json() as { sub: string; name?: string; given_name?: string; family_name?: string };
}

const isLinkedInAddress = (value: string) => {
    try {
        const url = new URL(value);
        return url.protocol === "https:" && (url.hostname === "linkedin.com" || url.hostname.endsWith(".linkedin.com"));
    } catch {
        return false;
    }
};

type RegisteredUpload = {
    value?: {
        asset?: string;
        uploadMechanism?: { "com.linkedin.digitalmedia.uploading.MediaUploadHttpRequest"?: { uploadUrl?: string; headers?: Record<string, string> } };
    };
};

/** Gives LinkedIn the image's bytes and returns the id a post refers to it by. */
export async function uploadImage(token: string, memberId: string, image: { bytes: Uint8Array; mimeType: string }) {
    const registered = await call(`${API}/v2/assets?action=registerUpload`, {
        method: "POST",
        headers: jsonHeaders(token),
        body: JSON.stringify({
            registerUploadRequest: {
                recipes: ["urn:li:digitalmediaRecipe:feedshare-image"],
                owner: `urn:li:person:${memberId}`,
                serviceRelationships: [{ relationshipType: "OWNER", identifier: "urn:li:userGeneratedContent" }],
            },
        }),
    });
    const { value } = await registered.json() as RegisteredUpload;
    const upload = value?.uploadMechanism?.["com.linkedin.digitalmedia.uploading.MediaUploadHttpRequest"];
    // The token goes to this address too, so it must be LinkedIn's.
    if (!value?.asset || !upload?.uploadUrl || !isLinkedInAddress(upload.uploadUrl)) {
        throw new LinkedInError("LinkedIn did not say where to upload the image. Try again.");
    }
    await call(upload.uploadUrl, {
        method: "PUT",
        headers: { ...upload.headers, Authorization: `Bearer ${token}`, "Content-Type": image.mimeType },
        body: new Uint8Array(image.bytes),
    }, 120_000);
    return value.asset;
}

export type Share = { text: string; visibility: "PUBLIC" | "CONNECTIONS" } & (
    | { kind: "text" }
    | { kind: "link"; link: string }
    | { kind: "photo"; asset: string }
);

const MEDIA_CATEGORY = { text: "NONE", link: "ARTICLE", photo: "IMAGE" } as const;

/** Publishes on the person's own profile and returns the post's id. */
export async function createShare(token: string, memberId: string, share: Share) {
    const media = share.kind === "link" ? [{ status: "READY", originalUrl: share.link }]
        : share.kind === "photo" ? [{ status: "READY", media: share.asset }]
            : undefined;
    const response = await call(`${API}/v2/ugcPosts`, {
        method: "POST",
        headers: jsonHeaders(token),
        body: JSON.stringify({
            author: `urn:li:person:${memberId}`,
            lifecycleState: "PUBLISHED",
            specificContent: {
                "com.linkedin.ugc.ShareContent": {
                    shareCommentary: { text: share.text },
                    shareMediaCategory: MEDIA_CATEGORY[share.kind],
                    ...(media ? { media } : {}),
                },
            },
            visibility: { "com.linkedin.ugc.MemberNetworkVisibility": share.visibility },
        }),
    }, 60_000);
    const id = response.headers.get("x-restli-id") || (await response.json().catch(() => null) as { id?: string } | null)?.id;
    return id ?? "";
}

/** Why a connected profile was not found: its app credential was deleted, or it was disconnected. */
async function notConnected(userId: string, credentialId?: string) {
    const app = credentialId ? await prisma.credential.findFirst({ where: { id: credentialId, userId }, select: { id: true } }) : true;
    return new LinkedInError(app
        ? "This LinkedIn profile is no longer connected to Clock Work. Open the step, press Connect, and choose it again."
        : "The LinkedIn app this step used was deleted from Credentials, which disconnected its profile. Open the step, choose your LinkedIn app and press Connect.");
}

/** A connected profile with its decrypted token. Only call this inside the step that uses the token. */
export async function getAccountWithToken(userId: string, memberId: string, credentialId?: string) {
    const account = await prisma.linkedInAccount.findFirst({
        where: { userId, memberId, ...(credentialId ? { credentialId } : {}) },
        orderBy: { updatedAt: "desc" },
    });
    if (!account) throw await notConnected(userId, credentialId);
    if (account.expiresAt.getTime() <= Date.now()) {
        const ended = account.expiresAt.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
        throw new LinkedInError(`The LinkedIn sign-in ended on ${ended}: it lasts 60 days. Open the step and press Reconnect.`);
    }
    return { ...account, accessToken: decrypt(account.accessToken) };
}
