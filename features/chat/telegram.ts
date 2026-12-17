import { clip, type Failure } from "./failure";

/** Said after an answer that leaves it unclear whether the message went out. */
export const MAYBE_SENT = "The message may still have been sent: check the chat before running this again.";

/**
 * Telegram's side of the Send to Telegram step, shared by the dialog, the credential form and the run:
 * what a bot may send, how a chat is named, how AI Markdown becomes Telegram's formatting, the request
 * for each kind of message, and what Telegram's answers mean. Written up in
 * documentation/TELEGRAM_AND_WHATSAPP_NODES.md.
 */

/** One message holds up to 4,096 characters (counted after the formatting is read). */
export const TELEGRAM_MAX_CHARS = 4096;
/** A longer text is sent as several messages, up to this many. */
export const TELEGRAM_MAX_PARTS = 5;
/** A picture, file or video holds a caption of up to 1,024. */
export const TELEGRAM_CAPTION_MAX = 1024;
/** Telegram fetches a link itself: pictures up to 5 MB, other files up to 20 MB. */
export const TELEGRAM_LINK_LIMITS = { photo: "5 MB", document: "20 MB", video: "20 MB" } as const;

export type TelegramKind = "text" | "photo" | "document" | "video";
export const TELEGRAM_KINDS: TelegramKind[] = ["text", "photo", "document", "video"];
export const TELEGRAM_METHODS: Record<TelegramKind, string> = { text: "sendMessage", photo: "sendPhoto", document: "sendDocument", video: "sendVideo" };
/** How the text is read: as it is, as AI Markdown (turned into Telegram's formatting), or as Telegram HTML. */
export type TelegramFormat = "plain" | "markdown" | "html";
export const TELEGRAM_FORMATS: TelegramFormat[] = ["plain", "markdown", "html"];

/** A bot token: the bot's number, a colon and a long secret part. It becomes part of every address the bot is called at, so nothing else is accepted. */
export const TELEGRAM_TOKEN_PATTERN = /^\d{5,16}:[A-Za-z0-9_-]{30,60}$/;

/** A chat is a number (people are positive, groups and channels start with a minus) or a channel's @username. */
const CHAT_PATTERN = /^(-?\d{3,20}|@[A-Za-z][A-Za-z0-9_]{3,31})$/;
const CHAT_LINK = /^(?:https?:\/\/)?(?:www\.)?t\.me\/([A-Za-z][A-Za-z0-9_]{3,31})\/?$/i;

/** The chat to send to, tidied ("https://t.me/news" is "@news"), or null when the text is not a chat. */
export function normalizeChat(text: string): string | null {
    const value = text.trim();
    const link = CHAT_LINK.exec(value);
    if (link) return `@${link[1]}`;
    return CHAT_PATTERN.test(value) ? value : null;
}

/** The chat as Telegram wants it: a number when it is one, otherwise the @username. */
const chatParameter = (chat: string) => (/^-?\d+$/.test(chat) && Number.isSafeInteger(Number(chat)) ? Number(chat) : chat);

/** Enough of a token to recognise it, never enough to use it: "123456789:…aZ9x". */
export function maskTelegramToken(token: string) {
    const [id = "", secret = ""] = token.split(":");
    return secret.length >= 12 && /^\d+$/.test(id) ? `${id}:…${secret.slice(-4)}` : "…";
}

/**
 * True for a link Telegram cannot open because it points at the sender's own computer or network.
 * Telegram fetches a picture, file or video from its link itself, from its own servers.
 */
export function isLocalAddress(link: string) {
    let host: string;
    try {
        host = new URL(link).hostname.toLowerCase();
    } catch {
        return false;
    }
    return host === "localhost" || host === "[::1]" || /\.(localhost|local|internal|lan|home)$/.test(host)
        || /^(127|10)\./.test(host) || /^192\.168\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host) || /^169\.254\./.test(host) || host === "0.0.0.0";
}

/* ---------- Formatting ---------- */

export const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Text with the formatting of AI Markdown turned into Telegram HTML. Everything that is not formatting is escaped. */
function convertMarkdownPart(text: string) {
    return escapeHtml(text)
        // ![picture](https://…) and [words](https://…)  ->  a link
        .replace(/!?\[([^\]\n]*)\]\((https?:\/\/[^\s)"<>]+)\)/g, (_match, words: string, link: string) => `<a href="${link}">${words || link}</a>`)
        // # Heading  ->  bold
        .replace(/^#{1,6}[ \t]+(.+?)[ \t]*#*[ \t]*$/gm, (_match, title: string) => `<b>${title.replace(/^(\*\*|__)(.+)\1$/, "$2")}</b>`)
        // **bold** and __bold__
        .replace(/\*\*([^*\n]+?)\*\*/g, "<b>$1</b>")
        .replace(/(^|[^\w])__([^_\n]+?)__(?!\w)/g, "$1<b>$2</b>")
        // ~~struck~~
        .replace(/~~([^~\n]+?)~~/g, "<s>$1</s>")
        // - item, * item, + item  ->  • item   (before single asterisks are read as italics)
        .replace(/^([ \t]*)[-*+][ \t]+/gm, "$1• ")
        // *italic* and _italic_ (an underscore inside a word, like snake_case, is left alone)
        .replace(/(^|[^\w*])\*([^*\s][^*\n]*?)\*(?![\w*])/g, "$1<i>$2</i>")
        .replace(/(^|[^\w])_([^_\s][^_\n]*?)_(?!\w)/g, "$1<i>$2</i>");
}

/** How many characters Telegram counts in a text: its HTML formatting is not counted, and an entity is one character. */
export const visibleLength = (html: string) =>
    [...html.replace(/<[^>]*>/g, "").replace(/&(?:lt|gt|amp|quot|#\d+|#x[0-9a-f]+);/gi, "·")].length;

/** True when every tag Telegram is given is closed in the order it was opened. */
export function tagsBalanced(html: string) {
    const stack: string[] = [];
    for (const [, closing, name] of html.matchAll(/<(\/?)(b|i|s|u|code|pre|a)\b[^>]*>/g)) {
        if (!closing) stack.push(name);
        else if (stack.pop() !== name) return false;
    }
    return stack.length === 0;
}

/** Turns what an AI writes in Markdown into the HTML Telegram understands. Code is shown as code. */
export function markdownToTelegramHtml(text: string) {
    // Code blocks and spans sit at the odd positions of the split: they are escaped, and nothing inside is converted.
    return text.split(/(```[\s\S]*?```|`[^`\n]+`)/g).map((part, index) => {
        if (index % 2 === 0) return convertMarkdownPart(part);
        if (part.startsWith("```")) return `<pre>${escapeHtml(part.slice(3, -3).replace(/^[A-Za-z0-9_+-]*\n/, "").replace(/\n$/, ""))}</pre>`;
        return `<code>${escapeHtml(part.slice(1, -1))}</code>`;
    }).join("");
}

/** The text, how Telegram should read it, and the plain text to fall back on if Telegram cannot read the formatting. */
export function telegramText(text: string, format: TelegramFormat): { text: string; parseMode?: "HTML"; fallback?: string } {
    if (format === "html") return { text, parseMode: "HTML" };
    if (format === "plain") return { text };
    const converted = markdownToTelegramHtml(text);
    // A conversion that left a tag open would only be refused: send the text as written instead.
    return tagsBalanced(converted) ? { text: converted, parseMode: "HTML", fallback: text } : { text };
}

/* ---------- Requests ---------- */

export type TelegramMessage = {
    kind: TelegramKind;
    chat: string;
    /** The message, or the caption of a picture, file or video. */
    text: string;
    parseMode?: "HTML";
    /** The link to the picture, file or video. */
    mediaUrl?: string;
    silent: boolean;
    /** Show the preview of a link in the text. Only text messages have one. */
    linkPreview: boolean;
};

/** The body of one call to Telegram. */
export function telegramBody(message: TelegramMessage): Record<string, unknown> {
    const body: Record<string, unknown> = { chat_id: chatParameter(message.chat) };
    if (message.kind === "text") {
        body.text = message.text;
        if (!message.linkPreview) body.link_preview_options = { is_disabled: true };
    } else {
        body[message.kind] = message.mediaUrl;
        if (message.text) body.caption = message.text;
    }
    if (message.parseMode && message.text) body.parse_mode = message.parseMode;
    if (message.silent) body.disable_notification = true;
    return body;
}

export type TelegramDelivered = {
    messageId: string | null;
    chatId: string | null;
    /** The chat's title, @username or the person's name. */
    chatName: string | null;
    /** A link to the message, for messages in a public channel or group. */
    url: string | null;
};

/** From a successful answer: the message's id, where it went and, in a public chat, its link. */
export function readTelegramDelivered(body: string): TelegramDelivered {
    const empty: TelegramDelivered = { messageId: null, chatId: null, chatName: null, url: null };
    try {
        const result = (JSON.parse(body) as { result?: Record<string, unknown> } | null)?.result;
        if (!result || typeof result !== "object") return empty;
        const chat = result.chat && typeof result.chat === "object" ? result.chat as Record<string, unknown> : {};
        const messageId = typeof result.message_id === "number" ? String(result.message_id) : null;
        const username = typeof chat.username === "string" ? chat.username : null;
        const name = [chat.title, chat.username && `@${String(chat.username)}`, [chat.first_name, chat.last_name].filter((part) => typeof part === "string" && part).join(" ")]
            .find((candidate) => typeof candidate === "string" && candidate);
        return {
            messageId,
            chatId: typeof chat.id === "number" ? String(chat.id) : null,
            chatName: typeof name === "string" ? name : null,
            // A private chat has no address on the web.
            url: messageId && username && chat.type !== "private" ? `https://t.me/${username}/${messageId}` : null,
        };
    } catch {
        return empty;
    }
}

/* ---------- Failures ---------- */

export type TelegramFailure = Failure & {
    /** Telegram could not read the formatting: nothing was sent, so the text can be sent plain. */
    formatting?: boolean;
    /** The token itself is not accepted. */
    token?: boolean;
};

const BAD_TOKEN = "Telegram does not accept this bot token: it is wrong, or it was revoked in BotFather. Replace the credential with the current token.";
const BAD_FILE = (kind: string) =>
    `Telegram could not fetch the ${kind} from the link. It has to be a public link straight to the file (not a web page, and not on localhost), `
    + `at most ${kind === "picture" ? TELEGRAM_LINK_LIMITS.photo : TELEGRAM_LINK_LIMITS.document}.`;

/** What Telegram said when it did not take a message, as one sentence. `retryHeader` is its Retry-After, in seconds. */
export function readTelegramFailure(status: number, body: string, retryHeader: number | null, kind: TelegramKind = "text"): TelegramFailure {
    let reply: { error_code?: unknown; description?: unknown; parameters?: { retry_after?: unknown; migrate_to_chat_id?: unknown } } = {};
    try {
        const parsed: unknown = JSON.parse(body);
        if (parsed && typeof parsed === "object") reply = parsed;
    } catch {
        // Not JSON: the status says enough.
    }
    const said = typeof reply.description === "string" ? reply.description : "";
    const lower = said.toLowerCase();
    const code = typeof reply.error_code === "number" ? reply.error_code : status;
    const mediaWord = kind === "photo" ? "picture" : kind === "video" ? "video" : "file";

    if (code === 429 || status === 429) {
        const given = reply.parameters?.retry_after;
        const wait = Math.max(1, typeof given === "number" ? given : retryHeader ?? 5);
        return { message: `Telegram is limiting how fast this bot can send. Try again in about ${Math.ceil(wait)} seconds.`, retryAfter: wait };
    }
    // The gateway in front of Telegram was out of reach: the message never got in. (Not 504: it may have been processed.)
    if (status === 502 || status === 503) return { message: `Telegram is not answering right now (${status}).`, retryAfter: 5 };
    if (code === 401 || code === 404) return { message: BAD_TOKEN, token: true };

    if (code === 403) {
        if (lower.includes("blocked by the user")) return { message: "This person blocked your bot, so it cannot message them." };
        if (lower.includes("can't initiate conversation") || lower.includes("cannot initiate")) {
            return { message: "A bot cannot start a conversation: the person has to open your bot in Telegram and press Start first." };
        }
        if (lower.includes("kicked") || lower.includes("not a member") || lower.includes("was removed")) {
            return { message: "Your bot is no longer in this chat. Add it again (a channel needs it as an admin that may post)." };
        }
        if (lower.includes("not enough rights") || lower.includes("no rights") || lower.includes("have no rights")) {
            return { message: "Your bot is not allowed to post in this chat. In a channel, make it an admin that can post messages; in a group, allow it to send." };
        }
        if (lower.includes("deactivated")) return { message: "This Telegram account was deleted, so nothing can be sent to it." };
        return { message: `Telegram refused: your bot may not send there${said ? ` (${clip(said, 100)})` : ""}.` };
    }

    if (code === 400) {
        const migrated = reply.parameters?.migrate_to_chat_id;
        if (lower.includes("upgraded to a supergroup") || typeof migrated === "number") {
            return { message: `This group became a supergroup, which has a new chat number${typeof migrated === "number" ? `: ${migrated}` : ""}. Use it in the step.` };
        }
        if (lower.includes("chat not found") || lower.includes("chat_id is empty")) {
            return { message: "Telegram cannot find this chat. Check the chat number. A person has to open your bot and press Start first; a group or channel needs your bot added to it." };
        }
        if (lower.includes("message is too long")) return { message: `Telegram does not take messages over ${TELEGRAM_MAX_CHARS.toLocaleString()} characters. Shorten it.` };
        if (lower.includes("caption is too long")) return { message: `Telegram does not take captions over ${TELEGRAM_CAPTION_MAX.toLocaleString()} characters. Shorten it.` };
        if (lower.includes("text is empty") || lower.includes("message must be non-empty")) return { message: "The message is empty." };
        if (lower.includes("can't parse entities") || lower.includes("can't find end") || lower.includes("unsupported start tag") || lower.includes("unmatched end tag") || lower.includes("unclosed")) {
            return { message: `Telegram could not read the formatting: ${clip(said.replace(/^bad request:\s*/i, ""), 120)}`, formatting: true };
        }
        if (/wrong file identifier|http url|web page content|failed to get|wrong remote file|image_process_failed|photo_invalid_dimensions|file is too big|wrong type of the/.test(lower)) {
            return { message: BAD_FILE(mediaWord) };
        }
        return { message: `Telegram did not accept the message${said ? `: ${clip(said.replace(/^bad request:\s*/i, ""))}` : "."}` };
    }

    if (status >= 300 && status < 400) return { message: "Telegram sent Clock Work somewhere else, and it does not follow that." };
    return { message: `Telegram answered with an error (${code})${said ? `: ${clip(said)}` : ""}.${status >= 500 ? ` ${MAYBE_SENT}` : ""}` };
}
