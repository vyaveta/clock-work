/**
 * What went wrong, in words a person can act on. Every error screen (components/error/error-state.tsx) goes
 * through here, so the wording, and what is kept out of it, is decided in one place.
 *
 * Pure: no React and no browser, so the server, the browser and the tests all read errors the same way.
 * See documentation/ERROR_SCREENS.md.
 */

/** The few kinds of trouble a person can do something about. */
export type ErrorKind =
    /** The browser couldn't reach the server. */
    | "network"
    /** The session ended. */
    | "signed-out"
    /** Signed in, but not allowed. */
    | "forbidden"
    /** There is no such thing (anymore). */
    | "missing"
    /** Too many requests in a short time. */
    | "busy"
    /** The server failed: a bug, a database problem, a service that is down. */
    | "server"
    /** The page itself failed in the browser, or the cause isn't known. */
    | "app";

export type ErrorInfo = {
    kind: ErrorKind;
    /** The code the server gave (tRPC's, like NOT_FOUND), when it gave one. */
    code?: string;
    /** The HTTP status that went with it, when known. */
    status?: number;
    /** Next's reference for an error raised on the server. It matches a line in the server's log. */
    digest?: string;
    /** What the error said, cleaned of secrets and shortened. Null when it should stay with whoever runs the app. */
    message: string | null;
};

/** What each kind says. Written to follow any heading, like "Your workflows could not be loaded". */
export const ERROR_COPY: Record<ErrorKind, { title: string; description: string }> = {
    network: { title: "Can't reach Clock Work", description: "Check your internet connection, then try again." },
    "signed-out": { title: "You've been signed out", description: "Sign in again to continue." },
    forbidden: { title: "You don't have access to this", description: "If you think this is a mistake, report it and an admin will look." },
    missing: { title: "We couldn't find this", description: "It may have been deleted, or its owner may have made it private." },
    busy: { title: "Too many requests", description: "Wait a moment, then try again." },
    server: { title: "Something went wrong on our side", description: "Try again. If it keeps happening, report it so it can be fixed." },
    app: { title: "Something went wrong", description: "Try again. If it keeps happening, report it so it can be fixed." },
};

/** Messages longer than this are cut. A long one is a pasted query or a page of markup, not something to read. */
export const MAX_ERROR_MESSAGE = 400;

/** Shortens text to `max` characters, ending in "…" when something was cut. Never leaves half of an emoji behind. */
export function clip(text: string, max: number) {
    if (text.length <= max) return text;
    let end = max - 1;
    const last = text.charCodeAt(end - 1);
    // A high surrogate is the first half of a character made of two; without its second half it is garbage.
    if (last >= 0xd800 && last <= 0xdbff) end -= 1;
    return `${text.slice(0, end).trimEnd()}…`;
}

/**
 * Things that look like secrets, replaced before an error's words are shown or sent anywhere. This is a net, not a
 * promise: it catches the usual shapes (connection strings, tokens, keys, passwords in a URL or a setting) and the
 * messages of server errors are left out altogether where they could hold more (see `describeError`).
 */
const SECRETS: Array<[RegExp, string]> = [
    // Connection strings carry the password, the user and the host.
    [/\b(?:postgres(?:ql)?|mongodb(?:\+srv)?|mysql|redis|rediss|amqps?):\/\/\S+/gi, "[connection string hidden]"],
    // A name and password in front of a host: https://user:secret@example.com
    [/\b([a-z][a-z0-9+.-]*:\/\/)[^\s/@:]+:[^\s/@]+@/gi, "$1[hidden]@"],
    [/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, "Bearer [hidden]"],
    // A signed token: three base64 parts joined by dots.
    [/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, "[token hidden]"],
    // The prefixes the services this app talks to give their keys.
    [/\b(?:sk|pk|rk)[-_](?:live|test|proj|ant|or)?[-_]?[A-Za-z0-9_-]{16,}/gi, "[key hidden]"],
    [/\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}/g, "[key hidden]"],
    [/\bgithub_pat_[A-Za-z0-9_]{20,}/g, "[key hidden]"],
    [/\bxox[abprs]-[A-Za-z0-9-]{10,}/g, "[key hidden]"],
    [/\bAIza[0-9A-Za-z_-]{30,}/g, "[key hidden]"],
    [/\bAKIA[0-9A-Z]{16}\b/g, "[key hidden]"],
    // A Telegram bot token (number, colon, letters; in an address it follows "bot" directly) and a Meta access token.
    [/\d{6,}:[A-Za-z0-9_-]{30,}/g, "[key hidden]"],
    [/\bEA[A-Za-z0-9]{40,}/g, "[key hidden]"],
    // "password: hunter2", "api_key=abc123", `"token": "abc"`. Not what an earlier pass already hid, so hiding twice changes nothing.
    [/\b((?:api[_-]?key|access[_-]?token|refresh[_-]?token|id[_-]?token|token|secret|client[_-]?secret|password|passwd|pwd|authorization|signature)["']?\s*[:=]\s*["']?)(?!\[hidden\])[^\s"',;&)}\]]{4,}/gi, "$1[hidden]"],
    // The same in an address: ?token=abc&code=def
    [/([?&](?:token|key|code|secret|signature|sig|apikey|api_key|access_token)=)[^&\s#]+/gi, "$1[hidden]"],
];

export function redact(text: string) {
    return SECRETS.reduce((cleaned, [pattern, replacement]) => cleaned.replace(pattern, replacement), text);
}

const NETWORK = /failed to fetch|networkerror|network error|network request failed|load failed|fetch failed|err_internet_disconnected|econnrefused|enotfound|offline/i;

const asText = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : undefined);
const asRecord = (value: unknown) => (typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null);

function kindOf(code: string | undefined, status: number | undefined, digest: string | undefined, raw: string): ErrorKind {
    if (code === "UNAUTHORIZED" || status === 401) return "signed-out";
    if (code === "FORBIDDEN" || status === 403) return "forbidden";
    if (code === "NOT_FOUND" || status === 404) return "missing";
    if (code === "TOO_MANY_REQUESTS" || status === 429) return "busy";
    // The server answered, so it is the server's trouble, whatever the words say ("fetch failed" can be its own call to a database).
    if (code || status || digest) return "server";
    return NETWORK.test(raw) ? "network" : "app";
}

/**
 * Reads any thrown value (an Error, a tRPC error, Next's server error, a string) into something a screen can use.
 * Never throws, whatever it is given.
 *
 * `message` is kept only where it is safe and useful: messages this app wrote for people (not found, not allowed,
 * signed out, too many requests), and errors raised in the browser. What a server error says (a database's complaint
 * with table names, a library's with file paths) stays hidden in production, where Next hides it too; the reference
 * (`digest`) finds it in the server's log. In development nothing is hidden, because the people reading it run the app.
 */
export function describeError(error: unknown, options: { development?: boolean } = {}): ErrorInfo {
    const development = options.development ?? process.env.NODE_ENV !== "production";
    try {
        const source = asRecord(error);
        const data = asRecord(source?.data);
        const code = asText(data?.code);
        const status = typeof data?.httpStatus === "number" ? data.httpStatus : undefined;
        const digest = asText(source?.digest)?.slice(0, 40);
        const said = error instanceof Error ? error.message : (asText(error) ?? asText(source?.message));
        const raw = typeof said === "string" ? said.trim() : "";

        const kind = kindOf(code, status, digest, raw);
        const writtenForPeople = kind === "signed-out" || kind === "forbidden" || kind === "missing" || kind === "busy";
        const raisedInTheBrowser = kind === "network" || kind === "app";
        const message = raw && (development || writtenForPeople || raisedInTheBrowser) ? clip(redact(raw), MAX_ERROR_MESSAGE) : null;

        return {
            kind,
            ...(code ? { code } : {}),
            ...(status !== undefined ? { status } : {}),
            ...(digest ? { digest } : {}),
            message,
        };
    } catch {
        // Reading the error went wrong (a getter that throws): say nothing about it rather than fail inside an error screen.
        return { kind: "app", message: null };
    }
}

/** The facts about an error, one to a line, for a report and for showing a person exactly what is sent. */
export function technicalLines(info: ErrorInfo) {
    return [
        `Kind: ${info.kind}`,
        ...(info.code ? [`Code: ${info.code}`] : []),
        ...(info.status !== undefined ? [`Status: ${info.status}`] : []),
        ...(info.digest ? [`Reference: ${info.digest}`] : []),
        ...(info.message ? [`Message: ${info.message}`] : []),
    ];
}
