import "server-only";
import { load } from "cheerio";

/** The parts of a Gmail message resource this trigger reads (format "full" or "metadata"). */
export type GmailPart = {
    mimeType?: string;
    filename?: string;
    headers?: { name: string; value: string }[];
    body?: { size?: number; data?: string; attachmentId?: string };
    parts?: GmailPart[];
};

export type GmailMessage = {
    id: string;
    threadId?: string;
    labelIds?: string[];
    snippet?: string;
    /** When Gmail received it, in ms since 1970 (as text). */
    internalDate?: string;
    payload?: GmailPart;
};

/** What a run receives for the email that started it. */
export type GmailEmail = {
    id: string;
    threadId: string;
    link: string;
    from: string;
    fromName: string;
    fromEmail: string;
    replyTo: string;
    to: string;
    cc: string;
    subject: string;
    /** ISO time from the email's Date header, or when Gmail received it. */
    date: string;
    snippet: string;
    body: string;
    hasAttachments: boolean;
    attachmentNames: string[];
    attachments: { name: string; mimeType: string; size: number }[];
    labels: string[];
};

/** Longest body handed to a run; longer emails are cut here. */
export const MAX_BODY_CHARS = 20_000;

/** Words in a header written as =?UTF-8?B?…?= or =?UTF-8?Q?…?=. Readable text is left as it is. */
export function decodeHeader(value: string) {
    return value
        .replace(/(=\?[^?]+\?[bBqQ]\?[^?]*\?=)\s+(?==\?)/g, "$1")
        .replace(/=\?([^?]+)\?([bBqQ])\?([^?]*)\?=/g, (whole, charset: string, encoding: string, data: string) => {
            try {
                const bytes = encoding.toLowerCase() === "b"
                    ? Buffer.from(data, "base64")
                    : Buffer.from(data.replace(/_/g, " ").replace(/=([0-9A-Fa-f]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16))), "latin1");
                return new TextDecoder(charset.toLowerCase()).decode(bytes);
            } catch {
                return whole;
            }
        });
}

/** The first person in an address header: `Ann Lee <ann@acme.com>`, `"Lee, Ann" <ann@acme.com>` or `ann@acme.com`. */
export function parseAddress(value: string) {
    const text = decodeHeader(value).trim();
    const angle = /<([^<>]+)>/.exec(text);
    const email = (angle ? angle[1] : /[^\s<>(),;"]+@[^\s<>(),;"]+/.exec(text)?.[0] ?? "").trim().toLowerCase();
    const name = angle ? text.slice(0, angle.index).replace(/^["'\s]+|["'\s]+$/g, "").trim() : "";
    return { name, email };
}

export const headerOf = (part: GmailPart | undefined, name: string) =>
    part?.headers?.find((header) => header.name.toLowerCase() === name)?.value;

/** The text of one part, in its own character set. "" when Gmail left it out, as it does with attachments. */
export function decodeBody(part: GmailPart) {
    const data = part.body?.data;
    if (!data) return "";
    const bytes = Buffer.from(data, "base64url");
    const charset = /charset="?([^";\s]+)/i.exec(headerOf(part, "content-type") ?? "")?.[1];
    try {
        return new TextDecoder(charset?.toLowerCase() ?? "utf-8").decode(bytes);
    } catch {
        // A character set this server does not know.
        return bytes.toString("utf8");
    }
}

/** Readable text from an HTML email: no scripts or styles, one line per paragraph, row or list item. */
export function htmlToText(html: string) {
    const $ = load(html.slice(0, 500_000));
    $("script, style, head, title").remove();
    $("br").replaceWith("\n");
    $("p, div, tr, li, h1, h2, h3, h4, h5, h6, blockquote, table").each((_, element) => { $(element).append("\n"); });
    return tidy($.root().text());
}

/** One space between words, no blank run longer than one line. */
const tidy = (text: string) => text
    .replace(/\r/g, "")
    .replace(/[ \t ]+/g, " ")
    .split("\n").map((line) => line.trim()).join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

/** A picture shown inside the message (a logo in a signature), not a file the sender attached. */
const isInlineImage = (part: GmailPart) =>
    !!part.mimeType?.startsWith("image/")
    && /^inline/i.test(headerOf(part, "content-disposition")?.trim() ?? "")
    && headerOf(part, "content-id") !== undefined;

type Walked = { plain: string[]; html: string[]; attachments: { name: string; mimeType: string; size: number }[] };

function walk(part: GmailPart | undefined, found: Walked = { plain: [], html: [], attachments: [] }) {
    if (!part) return found;
    if (part.filename) {
        if (!isInlineImage(part)) found.attachments.push({ name: decodeHeader(part.filename), mimeType: part.mimeType ?? "application/octet-stream", size: part.body?.size ?? 0 });
    } else if (part.mimeType === "text/plain") {
        found.plain.push(decodeBody(part));
    } else if (part.mimeType === "text/html") {
        found.html.push(decodeBody(part));
    }
    for (const child of part.parts ?? []) walk(child, found);
    return found;
}

/** Out-of-office replies and delivery failures: mail an automatic reply to would only start a loop. */
export function isAutomatic(part: GmailPart | undefined, fromEmail: string) {
    const autoSubmitted = headerOf(part, "auto-submitted")?.trim().toLowerCase() ?? "no";
    return autoSubmitted.startsWith("auto-replied")
        || headerOf(part, "x-autoreply") !== undefined
        || headerOf(part, "x-autorespond") !== undefined
        || headerOf(part, "x-failed-recipients") !== undefined
        || /^(auto_reply|auto-reply)$/i.test(headerOf(part, "precedence")?.trim() ?? "")
        || /^(mailer-daemon|postmaster)@/.test(fromEmail);
}

/** The email behind a Gmail message, when Gmail received it, and whether it is an automatic message. */
export function parseMessage(message: GmailMessage) {
    const payload = message.payload;
    const { name: fromName, email: fromEmail } = parseAddress(headerOf(payload, "from") ?? "");
    const reply = parseAddress(headerOf(payload, "reply-to") ?? "").email;
    const received = Number(message.internalDate) || 0;
    const sent = Date.parse(headerOf(payload, "date") ?? "");
    const found = walk(payload);
    const plain = tidy(found.plain.join("\n"));
    const body = (plain || (found.html.length ? htmlToText(found.html.join("\n")) : "")).slice(0, MAX_BODY_CHARS);
    const threadId = message.threadId ?? message.id;

    const email: GmailEmail = {
        id: message.id,
        threadId,
        link: `https://mail.google.com/mail/u/0/#all/${threadId}`,
        from: decodeHeader(headerOf(payload, "from") ?? "").trim(),
        fromName,
        fromEmail,
        replyTo: reply || fromEmail,
        to: decodeHeader(headerOf(payload, "to") ?? "").trim(),
        cc: decodeHeader(headerOf(payload, "cc") ?? "").trim(),
        subject: decodeHeader(headerOf(payload, "subject") ?? "").trim(),
        date: new Date(Number.isNaN(sent) ? received : sent).toISOString(),
        snippet: message.snippet ?? "",
        body,
        hasAttachments: found.attachments.length > 0,
        attachmentNames: found.attachments.map((file) => file.name),
        attachments: found.attachments,
        labels: message.labelIds ?? [],
    };
    return { email, received, automatic: isAutomatic(payload, fromEmail) };
}
