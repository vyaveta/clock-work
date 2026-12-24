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

/**
 * The messages matching a Gmail search with the conversation each is in, as Gmail lists them (newest first). A page of
 * up to 500 costs Gmail's quota no more than a page of one. Spam and trash are left out unless `spam` is set.
 */
export async function listMessages(token: string, query: string, { pages = 3, pageSize = 100, spam = false } = {}) {
    const messages: { id: string; threadId: string }[] = [];
    let pageToken: string | undefined;
    for (let page = 0; page < pages; page++) {
        const params = new URLSearchParams({ q: query, maxResults: String(pageSize), fields: "messages(id,threadId),nextPageToken" });
        if (spam) params.set("includeSpamTrash", "true");
        if (pageToken) params.set("pageToken", pageToken);
        const result = await call<{ messages?: { id: string; threadId: string }[]; nextPageToken?: string }>(token, "/messages", params);
        messages.push(...(result.messages ?? []));
        pageToken = result.nextPageToken;
        if (!pageToken) break;
    }
    return { messages, more: !!pageToken };
}

/** Ids of the messages matching a Gmail search, newest first. Spam and trash are left out. */
export async function listMessageIds(token: string, query: string, options: { pages?: number; pageSize?: number } = {}) {
    const { messages, more } = await listMessages(token, query, options);
    return { ids: messages.map((message) => message.id), more };
}

const LIST_HEADERS = ["From", "To", "Subject", "Date", "Reply-To", "Auto-Submitted", "X-Autoreply", "X-Autorespond", "X-Failed-Recipients", "Precedence"];

/** One message: whole (`full`) or with only the `headers` asked for (`metadata`). */
export function getMessage(token: string, id: string, format: "full" | "metadata" = "full", headers = LIST_HEADERS) {
    const params = new URLSearchParams({ format });
    if (format === "metadata") for (const name of headers) params.append("metadataHeaders", name);
    return call<GmailMessage>(token, `/messages/${encodeURIComponent(id)}`, params);
}

/** The messages of a conversation, with their labels and times but nothing they say. */
export async function getThreadMessages(token: string, threadId: string) {
    const params = new URLSearchParams({ format: "minimal", fields: "messages(id,labelIds,internalDate)" });
    const thread = await call<{ messages?: GmailMessage[] }>(token, `/threads/${encodeURIComponent(threadId)}`, params);
    return thread.messages ?? [];
}
