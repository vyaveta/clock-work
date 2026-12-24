import "server-only";
import { decodeBody, headerOf, htmlToText, parseAddress, type GmailMessage, type GmailPart } from "@/features/triggers/gmail-trigger/parse";

/** What a mail server's "could not deliver" message says. See documentation/JOB_REPLIES.md. */
export type DeliveryFailure = {
    /** The addresses it says were not reached. */
    recipients: string[];
    /** The address itself is no good, so writing to it again is pointless. A full mailbox or a spam filter is not that. */
    badAddress: boolean;
    /** Why, in words that help the person decide what to do. */
    reason: string;
};

const FROM_SERVER = /^(?:mailer-daemon|mail-daemon|postmaster|microsoftexchange[0-9a-f]*)@/;
const SUBJECT = /\b(?:undeliver(?:able|ed)|delivery status notification|returned mail|failure notice|mail delivery (?:failed|failure|system)|delivery (?:has )?fail(?:ed|ure)|non-?delivery|not (?:be )?delivered|returned to sender)\b/i;
const RETRYING = /\b(?:will (?:retry|be retried|continue|keep) (?:trying|for)|will retry|still trying|has not (?:yet )?been delivered|you do not need to resend|only a warning)\b/i;

/** The machine-readable part, as lines of "Name: value". Depending on the sender, Gmail gives it as text or as the headers of inner parts. */
function reportLines(part: GmailPart | undefined, inside = false): string {
    if (!part || /^(?:message\/(?:rfc822|global)|text\/rfc822-headers)$/i.test(part.mimeType ?? "")) return "";
    const within = inside || /^message\/(?:global-)?delivery-status$/i.test(part.mimeType ?? "");
    const own = within ? [...(part.headers ?? []).map((header) => `${header.name}: ${header.value}`), decodeBody(part)] : [];
    return [...own, ...(part.parts ?? []).map((child) => reportLines(child, within))].filter(Boolean).join("\n");
}

/** What the notice says to a person, without the returned email: that one is ours, and it may well mention "policy" or "spam". */
function noticeText(part: GmailPart | undefined): string {
    if (!part || part.filename || /^(?:message\/|text\/rfc822-headers)/i.test(part.mimeType ?? "")) return "";
    const own = part.mimeType === "text/plain" ? decodeBody(part) : part.mimeType === "text/html" ? htmlToText(decodeBody(part)) : "";
    const text = [own, ...(part.parts ?? []).map(noticeText)].filter(Boolean).join("\n");
    const copy = /^-+ ?(?:below this line|this is a copy|original message|undelivered message|the following message)/im.exec(text);
    return (copy ? text.slice(0, copy.index) : text).slice(0, 8000);
}

const fields = (report: string, name: string) => [...report.matchAll(new RegExp(`^${name}:[ \\t]*(.+(?:\\n[ \\t]+.+)*)`, "gim"))].map((match) => match[1].replace(/\s+/g, " ").trim());
const addressesIn = (text: string) => [...text.matchAll(/[^\s<>()[\]:;,"']+@[^\s<>()[\]:;,"']+\.[a-z0-9-]{2,}/gi)].map((match) => match[0].toLowerCase());

const NO_DOMAIN = /\b(?:domain|host)\b.{0,80}\b(?:could(?:n't| not) be found|not found|does(?:n't| not) exist|no such)\b|\bnxdomain\b|\bno mx\b/;
const NO_ADDRESS = new RegExp([
    String.raw`\baddress (?:could(?:n't| not) be|was(?:n't| not)|not) found\b`,
    String.raw`\b(?:user|recipient|mailbox|account|address|e-?mail)\b.{0,60}\b(?:does(?:n't| not) exist|not found|is unknown|unknown|is (?:disabled|inactive)|has been disabled)\b`,
    String.raw`\b(?:no such|unknown|invalid|non-?existent) (?:user|recipient|mailbox|address|account|person)\b`,
    String.raw`\bnot a valid (?:user|recipient|mailbox|address)\b`,
    String.raw`\bno mailbox here\b`,
    String.raw`\brecipient address rejected: access denied\b`,
].join("|"));
const FULL = /\b(?:mailbox|inbox|storage|account)\b.{0,40}\b(?:full|over ?quota|out of (?:storage|space))\b|\bquota exceeded\b|\bover ?quota\b/;
const REFUSED = /\b(?:spam|unsolicited|blocked|blacklist\w*|block ?list\w*|denylist\w*|reputation|policy|dmarc|spf|dkim)\b/;
const TOO_LARGE = /\b(?:too large|size limit|maximum (?:message )?size|exceeds the)\b/;
const NO_ANSWER = /\b(?:timed out|time-?out|did(?:n't| not) (?:respond|accept|answer)|connection (?:refused|dropped)|unable to connect|unreachable)\b/;

/** Why it came back, from the server's status code first (5.1.1 is "no such address" everywhere) and its words otherwise. */
function explain(code: string, words: string): Pick<DeliveryFailure, "badAddress" | "reason"> {
    const noDomain = { badAddress: true, reason: "The part after the @ can't receive email." };
    const noAddress = { badAddress: true, reason: "The address doesn't exist." };
    // 5.1.7 and 5.1.8 are about the sender's address, and 5.7.x means the server didn't want this email.
    if (/^5\.(?:1\.2|4\.4|4\.310)$/.test(code)) return noDomain;
    if (/^5\.(?:1\.(?:1|3|4|6|10)|2\.1)$/.test(code)) return NO_DOMAIN.test(words) ? noDomain : noAddress;
    if (/^[45]\.2\.2$/.test(code) || FULL.test(words)) return { badAddress: false, reason: "Their mailbox is full." };
    if (!code.startsWith("5.7.")) {
        if (NO_DOMAIN.test(words)) return noDomain;
        if (NO_ADDRESS.test(words)) return noAddress;
    }
    if (/^5\.(?:3\.4|2\.3)$/.test(code) || TOO_LARGE.test(words)) return { badAddress: false, reason: "The email was too large for their server." };
    if (code.startsWith("5.7.") || REFUSED.test(words)) return { badAddress: false, reason: "Their server blocked it, often as spam." };
    if (code.startsWith("4.4.") || NO_ANSWER.test(words)) return { badAddress: false, reason: "Their mail server didn't answer." };
    return { badAddress: false, reason: `Their mail server refused it${code ? ` (error ${code})` : ""}.` };
}

/**
 * The delivery failure a message reports, or null when it is not one: ordinary mail, a read receipt, a note that it did
 * arrive, or a warning that the server is still trying (the failure follows if it gives up).
 */
export function readDeliveryFailure(message: GmailMessage): DeliveryFailure | null {
    const payload = message.payload;
    const type = headerOf(payload, "content-type") ?? "";
    if (/disposition-notification/i.test(type)) return null;
    const failed = headerOf(payload, "x-failed-recipients") ?? "";
    const report = reportLines(payload);
    const subject = headerOf(payload, "subject") ?? "";
    const fromServer = FROM_SERVER.test(parseAddress(headerOf(payload, "from") ?? "").email);
    if (!failed && !report && !/delivery-status/i.test(type) && !(fromServer && SUBJECT.test(subject))) return null;

    const notice = noticeText(payload);
    const words = `${fields(report, "Diagnostic-Code").join(" ")} ${notice}`.replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, " ").toLowerCase();
    const actions = fields(report, "Action").map((action) => action.toLowerCase());
    if (actions.length ? !actions.includes("failed") : /\bdelay(?:ed)?\b/i.test(subject) || RETRYING.test(notice)) return null;

    const codes = [...fields(report, "Status").join(" ").matchAll(/\b[45]\.\d{1,3}\.\d{1,3}\b/g)].map((match) => match[0]);
    // A gateway may sum it up as 5.0.0 and leave the real code in its words.
    const code = codes.find((item) => !/^5\.0\.0$/.test(item)) ?? /\b[45]\.[1-7]\.\d{1,3}\b/.exec(words)?.[0] ?? codes[0] ?? "";
    const named = addressesIn([failed, ...fields(report, "Final-Recipient"), ...fields(report, "Original-Recipient")].join(" "));
    return { recipients: [...new Set(named.length ? named : addressesIn(notice))], ...explain(code, words) };
}
