/**
 * Rules that keep job emails from looking like spam: how many go to one company, how far apart they go out, and who
 * must not be emailed. Pure, so the campaign page quotes the same numbers that are enforced; the records they are
 * checked against are read in server/send-guard.ts.
 *
 * There is no daily cap of our own: how many emails go out in a day is up to the person. The only daily limit left is
 * Gmail's (see `gmailLimitReason`), and the campaign page only counts what was sent today.
 */
import { baseDomain, isUnnamedCompany, nameWords } from "@/features/executions/components/hr-email-finder/contacts";

export const SEND_LIMITS = {
    /** Emails to one company... */
    perCompany: 2,
    /** ...in this many days. */
    companyDays: 30,
    /** The shortest time between two campaign emails. */
    gapMs: 90_000,
    /** A random extra on top, so they don't go out like clockwork. */
    jitterMs: 60_000,
};

export const DAY_MS = 86_400_000;
export const TYPICAL_GAP_MINUTES = Math.round((SEND_LIMITS.gapMs + SEND_LIMITS.jitterMs / 2) / 60_000);

/** How long this many emails take, one at a time at the usual gap: "about 40 minutes", "about 7 hours". */
export const describeRun = (emails: number) => {
    const minutes = emails * TYPICAL_GAP_MINUTES;
    return minutes < 90 ? `about ${minutes} minutes` : `about ${Math.round(minutes / 60)} hours`;
};

export type Recipient = { email: string; company?: string };
/** An email that was sent at `at`, or is waiting to be sent then. */
export type PastSend = Recipient & { at: number };
export type Block = { code: "blocked" | "address" | "company"; reason: string };

// Anyone can have an address on these, so sharing one says nothing about the company.
const PUBLIC_MAIL = new Set([
    "gmail.com", "googlemail.com", "yahoo.com", "yahoo.co.in", "yahoo.co.uk", "ymail.com", "rocketmail.com", "outlook.com",
    "hotmail.com", "live.com", "msn.com", "icloud.com", "me.com", "aol.com", "proton.me", "protonmail.com", "zoho.com",
    "zohomail.com", "zohomail.in", "rediffmail.com", "gmx.com", "mail.com", "yandex.com",
]);
// Recruiting systems give many employers an inbox on the system's own domain.
const RECRUITING_HOST = /^zohorecruitmail\./;

const domainOf = (email: string) => email.slice(email.lastIndexOf("@") + 1).toLowerCase();

/** The company's own domain in an address, or "" when many unrelated people share it. */
export const companyDomain = (email: string) => {
    const domain = baseDomain(domainOf(email));
    return PUBLIC_MAIL.has(domain) || RECRUITING_HOST.test(domain) ? "" : domain;
};

const companyName = (company = "") => isUnnamedCompany(company) ? "" : nameWords(company).join(" ");

/** The same address, the same company domain or the same company name. */
export function sameCompany(a: Recipient, b: Recipient) {
    if (a.email.toLowerCase() === b.email.toLowerCase()) return true;
    const domain = companyDomain(a.email);
    if (domain && domain === companyDomain(b.email)) return true;
    const name = companyName(a.company);
    return Boolean(name) && name === companyName(b.company);
}

/** The entries of the "Never email" box: one per line, or separated by commas. */
export const parseDoNotContact = (text = "") =>
    [...new Set(text.split(/[\n,;]+/).map((entry) => entry.trim().toLowerCase()).filter(Boolean))];

/** The "Never email" entry that covers a recipient: an address, a domain or a company name. */
export function blockedBy(entries: string[], to: Recipient) {
    const email = to.email.toLowerCase();
    const domain = domainOf(email);
    const company = nameWords(to.company ?? "");
    return entries.find((entry) => {
        if (/.@/.test(entry)) return entry === email;
        const value = entry.replace(/^@/, "").replace(/^www\./, "");
        if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(value)) return domain === value || domain.endsWith(`.${value}`);
        const words = nameWords(entry);
        if (!words.length) return false;
        // "Infosys" covers the company "Infosys BPM", and any address at infosys.com.
        return words.every((word, index) => company[index] === word)
            || (words.length === 1 && companyDomain(email).split(".")[0] === words[0]);
    });
}

/** The words for each rule. Held drafts keep them as text, and `reasonCode` reads them back, so they live together. */
export const addressReason = (email: string) => `${email} was already emailed.`;
const blockedReason = (entry: string) => `It matches "${entry}" on your Never email list.`;
const companyReason = () => `This company already has ${SEND_LIMITS.perCompany} emails from you in ${SEND_LIMITS.companyDays} days.`;

/** Which rule a saved reason came from, or null. Matches any numbers, as the limits may have changed since it was saved. */
export function reasonCode(reason: string): Block["code"] | null {
    if (/ on your Never email list\.$/.test(reason)) return "blocked";
    if (/ was already emailed\.$/.test(reason)) return "address";
    if (/^This company already has \d+ emails? from you in \d+ days\.$/.test(reason)) return "company";
    return null;
}

/** What an email was held with while the app still had a daily limit of its own. Nothing is held for it any more. */
const RETIRED_DAILY_REASON = /^You've reached \d+ job emails in 24 hours\./;

/**
 * A saved reason as it should be shown now. A draft held by the retired daily limit keeps those words in the database;
 * they read as nothing, so the draft shows as an ordinary one that can be sent.
 */
export const currentReason = (reason?: string | null) => (!reason || RETIRED_DAILY_REASON.test(reason) ? "" : reason);

/** Gmail's own words when the account has sent all that Google allows: "Rate Limit Exceeded", "User-rate limit exceeded", "Daily Limit Exceeded"… */
const GMAIL_LIMIT_WORDS = /(?:daily|sending|user[- ]rate|rate)\s+limit|limit for sending|quota/i;

/** Whether an error from Gmail says the account has reached the most it may send. */
export const isGmailLimit = (message: string) => GMAIL_LIMIT_WORDS.test(message);

/**
 * What a held email says when Gmail stopped it. With no daily limit of the app's own, Google's is the only one: about
 * 500 emails a day from a free Gmail account and 2,000 from Google Workspace, lifted again within 1 to 24 hours.
 */
export const gmailLimitReason = () =>
    "Gmail's own sending limit was reached. Google allows about 500 emails a day from a free Gmail account and 2,000 from Google Workspace, and lifts it again within 1 to 24 hours. Send it again later.";

/**
 * The rules a person may decide to ignore for one email: contacting an address or company again. The Never email
 * list is their own instruction, so it cannot be skipped.
 */
export const OVERRIDABLE: readonly Block["code"][] = ["address", "company"];

/** Whether a held draft's reason is one the person can choose to send past. */
export function canSendAnyway(reason: string) {
    const code = reasonCode(reason);
    return code !== null && OVERRIDABLE.includes(code);
}

/**
 * Why this email may not go out now, or null. `onceOnly` also refuses an address emailed before.
 * `anyway` is the person's choice to send past the repeat-contact rules (`OVERRIDABLE`): an address emailed
 * before, and the limit per company. The Never email list still holds.
 */
export function checkSend(to: Recipient, history: PastSend[], doNotContact: string[], now: number, { onceOnly = false, anyway = false } = {}): Block | null {
    const entry = blockedBy(doNotContact, to);
    if (entry) return { code: "blocked", reason: blockedReason(entry) };
    const email = to.email.toLowerCase();
    if (onceOnly && !anyway && history.some((send) => send.email.toLowerCase() === email)) {
        return { code: "address", reason: addressReason(email) };
    }
    const since = now - SEND_LIMITS.companyDays * DAY_MS;
    if (!anyway && history.filter((send) => send.at >= since && sameCompany(send, to)).length >= SEND_LIMITS.perCompany) {
        return { code: "company", reason: companyReason() };
    }
    return null;
}

/** When the next email may go, given the last one sent or already scheduled (0 for none). */
export const nextTurn = (lastAt: number, now: number, random = Math.random) =>
    lastAt ? Math.max(now, lastAt + SEND_LIMITS.gapMs + Math.round(random() * SEND_LIMITS.jitterMs)) : now;

/**
 * Splits recipients into those that can be queued, each with its send time, and those held back. `again` marks a
 * follow-up: its address was emailed before, on purpose. The limit per company still counts it.
 */
export function planSends<T extends Recipient & { again?: boolean }>(recipients: T[], history: PastSend[], doNotContact: string[], now: number, random = Math.random, { anyway = false } = {}) {
    const sends = [...history];
    const accepted: (T & { sendAt: number })[] = [];
    const held: (T & Block)[] = [];
    for (const to of recipients) {
        const block = checkSend(to, sends, doNotContact, now, { onceOnly: !to.again, anyway });
        if (block) {
            held.push({ ...to, ...block });
            continue;
        }
        const sendAt = nextTurn(Math.max(0, ...sends.map((send) => send.at)), now, random);
        accepted.push({ ...to, sendAt });
        sends.push({ email: to.email, company: to.company, at: sendAt });
    }
    return { accepted, held };
}

/**
 * `planSends` for jobs that each have several addresses and get one email: for every job, the first of its addresses
 * (in the order given, best first) that may be emailed, with its send time. A job none of whose addresses may be
 * emailed is held, for the reason that stopped its first address.
 */
export function planJobSends<T extends { company?: string; emails: string[] }>(jobs: T[], history: PastSend[], doNotContact: string[], now: number, random = Math.random) {
    const sends = [...history];
    const accepted: (T & { email: string; sendAt: number })[] = [];
    const held: (T & Block)[] = [];
    for (const job of jobs) {
        let first: Block | null = null;
        let email: string | undefined;
        for (const candidate of job.emails) {
            const block = checkSend({ email: candidate, company: job.company }, sends, doNotContact, now, { onceOnly: true });
            if (!block) {
                email = candidate;
                break;
            }
            first ??= block;
        }
        if (email === undefined) {
            if (first) held.push({ ...job, ...first });
            continue;
        }
        const sendAt = nextTurn(Math.max(0, ...sends.map((send) => send.at)), now, random);
        accepted.push({ ...job, email, sendAt });
        sends.push({ email, company: job.company, at: sendAt });
    }
    return { accepted, held };
}

const HELD: Record<Block["code"], string> = {
    blocked: "on your Never email list",
    address: "already emailed",
    company: `at the limit of ${SEND_LIMITS.perCompany} per company`,
};

/** Such as "2 already emailed, 1 at the limit of 2 per company". */
export const describeHeld = (held: Pick<Block, "code">[]) => (Object.keys(HELD) as Block["code"][])
    .map((code) => ({ code, count: held.filter((item) => item.code === code).length }))
    .filter(({ count }) => count)
    .map(({ code, count }) => `${count} ${HELD[code]}`)
    .join(", ");
