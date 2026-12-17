import { MAYBE_POSTED, clip, type Failure } from "./failure";

/** Discord takes up to 2,000 characters in one message. */
export const DISCORD_MAX_CHARS = 2000;
/** A longer text is sent as several messages, up to this many. */
export const DISCORD_MAX_PARTS = 5;
export const DISCORD_NAME_MAX = 80;

/** Where to cut text of `limit` or more characters: after a blank line, a line or a word, if one is near the end. */
function cutPoint(text: string, limit: number) {
    const window = text.slice(0, limit);
    for (const separator of ["\n\n", "\n", " "]) {
        const at = window.lastIndexOf(separator);
        if (at >= limit * 0.5) return at;
    }
    // No good place: cut mid-word, but never between the two halves of an emoji.
    const high = window.charCodeAt(limit - 1);
    return high >= 0xd800 && high <= 0xdbff ? limit - 1 : limit;
}

/** Cuts a text into messages Discord accepts, at paragraph, line or word ends where it can. */
export function splitForDiscord(text: string, limit = DISCORD_MAX_CHARS): string[] {
    const parts: string[] = [];
    let rest = text.trim();
    while (rest.length > limit) {
        const at = cutPoint(rest, limit);
        parts.push(rest.slice(0, at).trim());
        rest = rest.slice(at).trim();
    }
    if (rest) parts.push(rest);
    return parts;
}

/**
 * The body of one webhook call. Unless pings are wanted, nobody is notified: "@everyone" in text that
 * came from a form, a feed or an AI reply would otherwise notify the whole server.
 */
export function discordPayload({ content, name, avatar, mentions }: { content: string; name?: string; avatar?: string; mentions: boolean }) {
    return {
        content,
        ...(name ? { username: name } : {}),
        ...(avatar ? { avatar_url: avatar } : {}),
        ...(mentions ? {} : { allowed_mentions: { parse: [] as string[] } }),
    };
}

/** The first complaint in Discord's "Invalid Form Body" answer: { errors: { username: { _errors: [{ message }] } } }. */
function firstFormError(errors: unknown, path: string[] = []): string | null {
    if (!errors || typeof errors !== "object" || path.length > 6) return null;
    const record = errors as Record<string, unknown>;
    const list = record._errors;
    if (Array.isArray(list) && list.length) {
        const message = (list[0] as { message?: unknown } | null)?.message;
        if (typeof message === "string") return path.length ? `${path.join(".")}: ${message}` : message;
    }
    for (const [key, value] of Object.entries(record)) {
        if (key === "_errors") continue;
        const found = firstFormError(value, [...path, key]);
        if (found) return found;
    }
    return null;
}

/** What Discord said when it did not take a message, as one sentence. `retryHeader` is its Retry-After, in seconds. */
export function readDiscordFailure(status: number, body: string, retryHeader: number | null): Failure {
    let reply: { message?: unknown; retry_after?: unknown; errors?: unknown } = {};
    try {
        const parsed: unknown = JSON.parse(body);
        if (parsed && typeof parsed === "object") reply = parsed;
    } catch {
        // Not JSON: the status says enough.
    }
    const said = typeof reply.message === "string" ? reply.message : "";

    if (status === 429) {
        const wait = Math.max(0.5, typeof reply.retry_after === "number" ? reply.retry_after : retryHeader ?? 2);
        return { message: `Discord is limiting how fast this webhook can post. Try again in about ${Math.ceil(wait)} seconds.`, retryAfter: wait };
    }
    // The gateway in front of Discord was out of reach: the message never got in.
    if (status === 502 || status === 503 || status === 504) return { message: `Discord is not answering right now (${status}).`, retryAfter: 5 };
    if (status === 401 || status === 404) {
        return { message: "Discord does not know this webhook: it was deleted, or its address is wrong. Create a new webhook in the channel and replace the credential." };
    }
    if (status === 400) {
        const detail = firstFormError(reply.errors) ?? said;
        return { message: `Discord did not accept the message${detail ? `: ${clip(detail)}` : "."}` };
    }
    if (status === 403) return { message: "Discord refused: this webhook is not allowed to post." };
    if (status >= 300 && status < 400) {
        return { message: "The webhook address sent Clock Work somewhere else, and it does not follow that. Replace the credential with a fresh webhook URL." };
    }
    return { message: `Discord answered with an error (${status})${said ? `: ${clip(said)}` : ""}.${status >= 500 ? ` ${MAYBE_POSTED}` : ""}` };
}

/** From a successful webhook call (made with ?wait=true): the message's id and the channel's. */
export function readDiscordDelivered(body: string): { messageId: string | null; channelId: string | null } {
    try {
        const parsed = JSON.parse(body) as { id?: unknown; channel_id?: unknown } | null;
        return {
            messageId: typeof parsed?.id === "string" ? parsed.id : null,
            channelId: typeof parsed?.channel_id === "string" ? parsed.channel_id : null,
        };
    } catch {
        return { messageId: null, channelId: null };
    }
}
