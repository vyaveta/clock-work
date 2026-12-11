// Settings of the Gmail trigger, shared by the editor, the checks and the run history.

export const GMAIL_INTERVALS = [
    { value: 5, label: "5 minutes" },
    { value: 15, label: "15 minutes" },
    { value: 30, label: "30 minutes" },
    { value: 60, label: "1 hour" },
    { value: 360, label: "6 hours" },
] as const;
export const DEFAULT_GMAIL_INTERVAL = 15;

/** Emails one check starts runs for; the rest follow a minute later. */
export const MAX_RUNS_PER_CHECK = 10;
export const MAX_TERMS = 20;
export const MAX_SENDERS = 30;

export type GmailTriggerData = {
    variableName: string;
    /** Addresses or domains, e.g. "boss@acme.com, @client.org". */
    mailFrom: string;
    /** One address the email was sent to, for mail that arrives through an alias. */
    mailTo: string;
    /** Phrases of which the subject has one. */
    subjectWords: string;
    /** Phrases looked for anywhere in the email. */
    words: string;
    wordsMatch: "any" | "all";
    /** Phrases the email must not have. */
    excludeWords: string;
    attachment: "any" | "with" | "without";
    place: "inbox" | "primary" | "anywhere";
    unreadOnly: boolean;
    /** Leave out what you sent yourself. */
    skipOwn: boolean;
    /** Leave out out-of-office replies and bounces, which could set off endless loops. */
    skipAutomatic: boolean;
    /** Extra Gmail search, as typed in Gmail's search box. */
    mailSearch: string;
    /** Minutes between checks. */
    interval: number;
};

const text = (value: unknown) => typeof value === "string" ? value : "";
const oneOf = <T extends string>(value: unknown, options: readonly T[], fallback: T) => options.includes(value as T) ? value as T : fallback;

export const toGmailInterval = (value: unknown) =>
    GMAIL_INTERVALS.some((interval) => interval.value === Number(value)) ? Number(value) : DEFAULT_GMAIL_INTERVAL;

/** Saved node data, with defaults for anything missing or unknown. */
export function toGmailTriggerData(data?: Partial<GmailTriggerData> | Record<string, unknown>): GmailTriggerData {
    const raw = (data ?? {}) as Record<string, unknown>;
    return {
        variableName: typeof raw.variableName === "string" ? raw.variableName : "email",
        mailFrom: text(raw.mailFrom),
        mailTo: text(raw.mailTo),
        subjectWords: text(raw.subjectWords),
        words: text(raw.words),
        wordsMatch: oneOf(raw.wordsMatch, ["any", "all"], "any"),
        excludeWords: text(raw.excludeWords),
        attachment: oneOf(raw.attachment, ["any", "with", "without"], "any"),
        place: oneOf(raw.place, ["inbox", "primary", "anywhere"], "inbox"),
        unreadOnly: raw.unreadOnly === true,
        skipOwn: raw.skipOwn !== false,
        skipAutomatic: raw.skipAutomatic !== false,
        mailSearch: text(raw.mailSearch).slice(0, 500),
        interval: toGmailInterval(raw.interval),
    };
}

/** A trigger dropped on the canvas has no settings until its dialog is saved. Then it does not watch: no filters would mean every email starts a run. */
export const isGmailConfigured = (data?: Record<string, unknown>) => typeof data?.interval === "number";

/** Rough number of checks in a 30-day month. */
export const checksPerMonth = (minutes: number) => Math.round((30 * 24 * 60) / minutes);

/** Phrases separated by commas or new lines. Quotes are dropped; repeats are removed. */
export function splitTerms(value: string) {
    const terms = value.split(/[\n,]+/).map((term) => term.replace(/["“”]/g, "").replace(/\s+/g, " ").trim()).filter(Boolean);
    return [...new Set(terms.map((term) => term.slice(0, 100)))].slice(0, MAX_TERMS);
}

const ADDRESS = /^[^\s@<>(),;:"]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/;
const DOMAIN = /^(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,}$/;

/** What a sender entry is: an address, a domain ("@acme.com" or "acme.com"), or neither. */
export function senderKind(entry: string): "address" | "domain" | null {
    if (ADDRESS.test(entry)) return "address";
    return DOMAIN.test(entry.replace(/^@/, "")) ? "domain" : null;
}

/** The senders in a From field, lower-case, with the entries that are neither an address nor a domain listed apart. */
export function parseSenders(value: string) {
    const entries = value.split(/[\s,;]+/)
        .map((entry) => entry.replace(/^mailto:/i, "").replace(/^[<"']+|[>"']+$/g, "").trim().toLowerCase())
        .filter(Boolean);
    const valid: string[] = [];
    const invalid: string[] = [];
    for (const entry of new Set(entries)) {
        const kind = senderKind(entry);
        if (kind === "domain") valid.push(entry.replace(/^@/, ""));
        else if (kind) valid.push(entry);
        else invalid.push(entry);
    }
    return { valid: valid.slice(0, MAX_SENDERS), invalid, tooMany: valid.length > MAX_SENDERS };
}

/** Whether the address an email came from is one of the senders: the same address, or an address at the domain (or below it). */
export function senderMatches(fromEmail: string, senders: string[]) {
    if (!senders.length) return true;
    const address = fromEmail.trim().toLowerCase();
    const domain = address.slice(address.lastIndexOf("@") + 1);
    return senders.some((sender) => senderKind(sender) === "address"
        ? address === sender
        : !!domain && (domain === sender || domain.endsWith(`.${sender}`)));
}

const quote = (term: string) => `"${term}"`;

/** The Gmail search for a trigger: what Gmail should return, before the time of the last check is added. */
export function buildSearch(config: GmailTriggerData) {
    const parts: string[] = [];
    const senders = parseSenders(config.mailFrom).valid;
    if (senders.length) parts.push(senders.length === 1 ? `from:${senders[0]}` : `from:(${senders.join(" OR ")})`);
    const to = config.mailTo.trim().toLowerCase();
    if (to && senderKind(to)) parts.push(`to:${to}`);
    const subject = splitTerms(config.subjectWords);
    if (subject.length) parts.push(`subject:(${subject.map(quote).join(" OR ")})`);
    const words = splitTerms(config.words);
    if (words.length) parts.push(config.wordsMatch === "all" ? words.map(quote).join(" ") : `(${words.map(quote).join(" OR ")})`);
    for (const word of splitTerms(config.excludeWords)) parts.push(`-${quote(word)}`);
    if (config.attachment === "with") parts.push("has:attachment");
    if (config.attachment === "without") parts.push("-has:attachment");
    if (config.place === "inbox") parts.push("in:inbox");
    if (config.place === "primary") parts.push("in:inbox category:primary");
    if (config.unreadOnly) parts.push("is:unread");
    if (config.skipOwn) parts.push("-from:me");
    // Drafts and chats are not mail that arrived.
    parts.push("-in:drafts -in:chats");
    const own = config.mailSearch.trim();
    if (own) parts.push(`(${own})`);
    return parts.join(" ");
}

/** What is wrong with the filters, if anything. */
export function gmailTriggerProblem(config: GmailTriggerData): { field: keyof GmailTriggerData; message: string } | null {
    const senders = parseSenders(config.mailFrom);
    if (senders.invalid.length) {
        return { field: "mailFrom", message: `"${senders.invalid[0]}" is not an email address or a domain like acme.com.` };
    }
    if (senders.tooMany) return { field: "mailFrom", message: `Use at most ${MAX_SENDERS} senders.` };
    if (config.mailTo.trim() && !senderKind(config.mailTo.trim().toLowerCase())) {
        return { field: "mailTo", message: "Enter one email address." };
    }
    if (config.subjectWords.split(/[\n,]+/).filter((term) => term.trim()).length > MAX_TERMS) return { field: "subjectWords", message: `Use at most ${MAX_TERMS} phrases.` };
    if (config.words.split(/[\n,]+/).filter((term) => term.trim()).length > MAX_TERMS) return { field: "words", message: `Use at most ${MAX_TERMS} phrases.` };
    return null;
}

/** Whether any filter narrows the emails, apart from where to look. */
export const hasFilters = (config: GmailTriggerData) =>
    !!(config.mailFrom.trim() || config.mailTo.trim() || config.subjectWords.trim() || config.words.trim()
        || config.excludeWords.trim() || config.mailSearch.trim() || config.attachment !== "any" || config.unreadOnly);

/** The line under the node on the canvas, and in workflow lists. */
export function describeGmailTrigger(config: GmailTriggerData) {
    const senders = parseSenders(config.mailFrom).valid;
    const subject = splitTerms(config.subjectWords);
    const words = splitTerms(config.words);
    const what = senders.length
        ? `from ${senders.length > 2 ? `${senders.slice(0, 2).join(", ")} +${senders.length - 2}` : senders.join(", ")}`
        : subject.length
            ? `with "${subject[0]}" in the subject${subject.length > 1 ? " …" : ""}`
            : words.length
                ? `mentioning "${words[0]}"${words.length > 1 ? " …" : ""}`
                : config.mailSearch.trim() ? "matching your search" : "";
    return `New email${what ? ` ${what}` : ""}`;
}

/** What the trigger hands to the steps after it, below the result name. */
export const GMAIL_FIELDS: [path: string, description: string][] = [
    ["subject", "Subject line"],
    ["body", "The message as plain text"],
    ["fromEmail", "Sender's address"],
    ["fromName", "Sender's name"],
    ["from", "Sender, as \"Name <address>\""],
    ["replyTo", "Where a reply should go (the sender, unless the email says otherwise)"],
    ["to", "Who it was sent to"],
    ["cc", "Who was copied"],
    ["date", "When it was sent"],
    ["snippet", "The first lines of the message"],
    ["hasAttachments", "Whether it has files attached"],
    ["attachmentNames", "Names of the attached files"],
    ["link", "Link to open it in Gmail"],
    ["threadId", "Gmail conversation id"],
    ["id", "Gmail message id"],
];
