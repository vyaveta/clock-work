import "server-only";
import { CALLS_PER_MINUTE, MAX_BODY_BYTES, MAX_BODY_KB } from "./config";

/**
 * Turns a call to a Webhook trigger's URL into the data a run starts with.
 * The rules are also written up for users in documentation/LOOP_AND_WEBHOOK_NODES.md; keep the two in step.
 */

/** Inngest events can carry 256 KB. What a run starts with, once written out as JSON, must fit in that. */
const MAX_PAYLOAD_BYTES = 240_000;
/** Whatever else the caller sends is kept, except what would give a login away. */
const PRIVATE_HEADERS = new Set(["cookie", "authorization", "proxy-authorization"]);

export type WebhookPayload = {
    method: string;
    /** Parameters in the URL. One given twice becomes a list. */
    query: Record<string, string | string[]>;
    headers: Record<string, string>;
    /** JSON as the object or list it holds; a form as an object; anything else as text. Null when nothing was sent. */
    body: unknown;
    receivedAt: string;
};

/** A call that can't be used, with the HTTP status to answer it with. */
export class WebhookRequestError extends Error {
    constructor(readonly status: number, message: string) {
        super(message);
    }
}

const addValue = (target: Record<string, string | string[]>, key: string, value: string) => {
    const current = target[key];
    target[key] = current === undefined ? value : Array.isArray(current) ? [...current, value] : [current, value];
};

/** The body as text, refusing more than MAX_BODY_BYTES without reading the rest. */
async function readText(request: Request) {
    const tooBig = () => new WebhookRequestError(413, `The body is larger than ${MAX_BODY_KB} KB.`);
    if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) throw tooBig();
    if (!request.body) return "";
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > MAX_BODY_BYTES) {
            await reader.cancel();
            throw tooBig();
        }
        chunks.push(value);
    }
    return Buffer.concat(chunks).toString("utf8");
}

function readBody(text: string, contentType: string): unknown {
    if (!text.trim()) return null;
    if (contentType === "application/json" || contentType.endsWith("+json")) {
        try {
            return JSON.parse(text);
        } catch {
            throw new WebhookRequestError(400, "The body isn't valid JSON.");
        }
    }
    if (contentType.startsWith("multipart/")) {
        throw new WebhookRequestError(415, "Send JSON, a URL-encoded form or plain text.");
    }
    // Plenty of callers send JSON without saying so (curl -d does, as a form). If it reads as JSON, it is.
    if (/^\s*[{[]/.test(text)) {
        try {
            return JSON.parse(text);
        } catch {
            // Not JSON after all.
        }
    }
    if (contentType === "application/x-www-form-urlencoded") {
        const fields: Record<string, string | string[]> = {};
        for (const [key, value] of new URLSearchParams(text)) addValue(fields, key, value);
        return fields;
    }
    return text;
}

export async function readWebhookRequest(request: Request): Promise<WebhookPayload> {
    const query: Record<string, string | string[]> = {};
    for (const [key, value] of new URL(request.url).searchParams) addValue(query, key, value);

    const headers: Record<string, string> = {};
    for (const [key, value] of request.headers) {
        if (!PRIVATE_HEADERS.has(key)) headers[key] = value;
    }

    const contentType = (request.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    const body = readBody(await readText(request), contentType);

    const payload: WebhookPayload = { method: request.method, query, headers, body, receivedAt: new Date().toISOString() };
    // Text full of quotes or accents grows when it is written as JSON, so the size is checked again as it will be sent.
    if (Buffer.byteLength(JSON.stringify(payload)) > MAX_PAYLOAD_BYTES) {
        throw new WebhookRequestError(413, `What was sent is larger than ${MAX_BODY_KB} KB.`);
    }
    return payload;
}

/*
 * Calls per minute one trigger accepts. A sender stuck in a loop would otherwise start a run for
 * every call, and a run can send emails. Kept in memory, so it is per server instance: it stops
 * floods, it is not a precise quota.
 */
const WINDOW_MS = 60_000;
const windows = new Map<string, { start: number; calls: number }>();

/** Counts a call. When the trigger has had too many, says how many seconds until it takes calls again. */
export function countCall(key: string, now = Date.now()): { allowed: true } | { allowed: false; retryAfter: number } {
    const current = windows.get(key);
    if (!current || now - current.start >= WINDOW_MS) {
        windows.set(key, { start: now, calls: 1 });
        // Keeps the map from growing with every trigger ever called.
        if (windows.size > 5000) for (const [id, item] of windows) if (now - item.start >= WINDOW_MS) windows.delete(id);
        return { allowed: true };
    }
    current.calls += 1;
    return current.calls > CALLS_PER_MINUTE
        ? { allowed: false, retryAfter: Math.max(1, Math.ceil((current.start + WINDOW_MS - now) / 1000)) }
        : { allowed: true };
}
