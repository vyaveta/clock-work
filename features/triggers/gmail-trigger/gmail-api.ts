import "server-only";
import type { GmailMessage } from "./parse";

const API = "https://gmail.googleapis.com/gmail/v1/users/me";

/** Gmail's answer to a request that failed, with a message a user can act on. */
export class GmailApiError extends Error {
    constructor(message: string, readonly status: number, readonly permanent: boolean) {
        super(message);
        this.name = "GmailApiError";
    }
}

type GoogleError = { error?: { message?: string; errors?: { reason?: string }[] } };

export function gmailErrorMessage(status: number, body: GoogleError) {
    const message = body.error?.message ?? "";
    const reason = body.error?.errors?.[0]?.reason ?? "";
    if (status === 401) return "Google access expired. Open the trigger and connect Google again.";
    if (reason === "accessNotConfigured" || /has not been used in project|is disabled/i.test(message)) {
        return "The Gmail API is turned off for this app. Turn it on in Google Cloud Console, under APIs & Services.";
    }
    if (reason === "insufficientPermissions" || /insufficient (authentication scopes|permission)/i.test(message)) {
        return "Google was not allowed to read your mail. Open the trigger, connect Google again and tick the box for reading email.";
    }
    if (status === 429 || reason === "rateLimitExceeded" || reason === "userRateLimitExceeded") return "Gmail is busy. The next check tries again.";
    return message ? `Gmail: ${message}` : `Gmail answered with error ${status}.`;
}

async function call<T>(token: string, path: string, params: URLSearchParams): Promise<T> {
    const response = await fetch(`${API}${path}?${params}`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(30_000),
    }).catch((error: unknown) => {
        throw new GmailApiError(error instanceof Error && error.name === "TimeoutError" ? "Gmail took too long to answer." : "Could not reach Gmail.", 0, false);
    });
    if (!response.ok) {
        const body = await response.json().catch(() => ({})) as GoogleError;
        // Errors a retry cannot fix are not worth repeating soon.
        throw new GmailApiError(gmailErrorMessage(response.status, body), response.status, response.status >= 400 && response.status < 500 && response.status !== 429);
    }
    return response.json() as Promise<T>;
}

/** Ids of the messages matching a Gmail search, as Gmail lists them (newest first). Spam and trash are left out. */
export async function listMessageIds(token: string, query: string, { pages = 3, pageSize = 100 } = {}) {
    const ids: string[] = [];
    let pageToken: string | undefined;
    for (let page = 0; page < pages; page++) {
        const params = new URLSearchParams({ q: query, maxResults: String(pageSize), fields: "messages(id),nextPageToken" });
        if (pageToken) params.set("pageToken", pageToken);
        const result = await call<{ messages?: { id: string }[]; nextPageToken?: string }>(token, "/messages", params);
        ids.push(...(result.messages ?? []).map((message) => message.id));
        pageToken = result.nextPageToken;
        if (!pageToken) break;
    }
    return { ids, more: !!pageToken };
}

/** One message: whole (`full`) or with only the headers a list needs (`metadata`). */
export function getMessage(token: string, id: string, format: "full" | "metadata" = "full") {
    const params = new URLSearchParams({ format });
    if (format === "metadata") {
        for (const name of ["From", "To", "Subject", "Date", "Reply-To", "Auto-Submitted", "X-Autoreply", "X-Autorespond", "X-Failed-Recipients", "Precedence"]) params.append("metadataHeaders", name);
    }
    return call<GmailMessage>(token, `/messages/${encodeURIComponent(id)}`, params);
}
