import "server-only";
import { headerOf, parseMessage, type GmailMessage } from "@/features/triggers/gmail-trigger/parse";
import { sameSubject, type MailReply } from "../replies";
import { excerptOf, isAboutApplication, looksAutomatic, mentionsTitle, ownWords, sortReply } from "../reply-text";
import { companyDomain, DAY_MS } from "../send-limits";
import { readDeliveryFailure } from "./delivery-failure";

/*
 * Finds the messages that answer job emails. The mailbox is only searched for the emails that were sent: messages in
 * the same conversation, from the address or company that was written to, and notices from mail servers. Everything
 * else is listed by id only and never opened. The mailbox is passed in, so the tests run without Gmail.
 * See documentation/JOB_REPLIES.md.
 */

/** An email that was sent, with the follow-up that went after it. */
export type SentMail = {
    id: string;
    to: string;
    jobTitle: string;
    subject: string;
    /** What was sent, to tell their words from a quote of ours. */
    texts: string[];
    sentAt: number;
    /** The Gmail conversations it is in. */
    threads: string[];
};

export type Listed = { id: string; threadId: string };

export type Mailbox = {
    /** Messages matching a Gmail search, newest first, spam included. */
    list(query: string): Promise<Listed[]>;
    /** One message, or null when it was deleted since it was listed. `metadata` has its headers and nothing it says. */
    get(id: string, format: "full" | "metadata"): Promise<GmailMessage | null>;
};

export type Answer = {
    mail: SentMail;
    reply: MailReply;
    /** The address belongs on the Never email list: it doesn't exist, or they asked to be left alone. */
    block: boolean;
};

/** Messages opened per check. Reading one whole costs 60 of the 6,000 units Gmail allows a person per minute. */
const MAX_OPENED = 50;
const AT_ONCE = 5;
/** Senders named in one search. */
const PER_SEARCH = 40;
/** Clocks differ a little between Gmail and here. */
const SLACK = 60_000;
/** A notice that names only the address is about an email sent this recently. */
const NOTICE_DAYS = 7;

const NOTICES = "{from:mailer-daemon from:postmaster subject:undeliverable subject:\"delivery status notification\" subject:\"mail delivery failed\" subject:\"returned mail\" subject:\"failure notice\"}";

/** The headers that show who sent a message and whether it is a mailing. */
export const SCAN_HEADERS = ["From", "Reply-To", "Subject", "Date", "Auto-Submitted", "X-Autoreply", "X-Autorespond", "X-Failed-Recipients", "Precedence", "List-Unsubscribe", "List-Id"];

/** A newsletter or another mailing, by the headers those must carry. */
const isMailing = (message: GmailMessage) =>
    headerOf(message.payload, "list-unsubscribe") !== undefined
    || headerOf(message.payload, "list-id") !== undefined
    || /^(?:bulk|list)$/i.test(headerOf(message.payload, "precedence")?.trim() ?? "");

const isGenerated = (message: GmailMessage) => /^auto-/i.test(headerOf(message.payload, "auto-submitted")?.trim() ?? "");
const NO_REPLY = /^(?:no-?_?\.?reply|do-?_?not-?_?reply|notifications?|alerts?|mailer)\b/i;

const chunks = <T>(items: T[], size: number) => Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, (index + 1) * size));

/** The email a message answers or reports on, and what it says. Null for everything that has nothing to do with one. */
export function readAnswer(message: GmailMessage, mails: SentMail[], own = ""): Answer | null {
    const labels = message.labelIds ?? [];
    if (["SENT", "DRAFT", "TRASH"].some((label) => labels.includes(label))) return null;
    const { email, received, automatic } = parseMessage(message);
    if (own && email.fromEmail === own.toLowerCase()) return null;
    const spam = labels.includes("SPAM");
    // Only what was sent before it can be answered by it, the latest first.
    const earlier = mails.filter((mail) => mail.sentAt <= received + SLACK).sort((a, b) => b.sentAt - a.sentAt);
    const inThread = earlier.filter((mail) => mail.threads.includes(email.threadId));
    const base = { at: new Date(received), by: "app" as const, messageId: message.id, threadId: email.threadId, ...(spam ? { spam } : {}) };

    const failure = readDeliveryFailure(message);
    if (failure) {
        const named = (mail: SentMail) => failure.recipients.includes(mail.to.toLowerCase());
        const mail = inThread.find(named) ?? inThread[0] ?? earlier.find((item) => named(item) && received - item.sentAt <= NOTICE_DAYS * DAY_MS);
        if (!mail) return null;
        // Their server passed it on to another address, and that one failed: the address on the job may be fine.
        const passedOn = failure.recipients.length > 0 && !named(mail);
        return {
            mail,
            reply: { ...base, outcome: "bounced", excerpt: passedOn ? `Their server could not pass it on to ${failure.recipients[0]}.` : failure.reason },
            block: failure.badAddress && !passedOn,
        };
    }

    const about = `${email.subject}\n${email.body}`;
    const domain = companyDomain(email.fromEmail);
    const direct = earlier.filter((mail) => mail.to.toLowerCase() === email.fromEmail || mail.to.toLowerCase() === email.replyTo);
    const company = domain ? earlier.filter((mail) => companyDomain(mail.to) === domain) : [];
    const candidates = inThread.length ? inThread : direct.length ? direct : company;
    if (!candidates.length) return null;
    // Two jobs at one company: the one the message names, or else the one written to last.
    const mail = candidates.find((item) => mentionsTitle(about, item.jobTitle)) ?? candidates[0];
    const known = inThread.length > 0 || direct.length > 0;
    const mailing = isMailing(message);

    const words = ownWords(email.body, mail.texts.join("\n"));
    const machine = automatic || mailing || isGenerated(message) || (!inThread.length && NO_REPLY.test(email.fromEmail)) || looksAutomatic(email.subject, words);
    const { outcome, stop } = sortReply({ words, subject: sameSubject(email.subject, mail.subject) ? "" : email.subject, automatic: machine });

    if (!inThread.length) {
        // Outside the conversation a company also sends orders, codes and offers. Those are not answers.
        if (!isAboutApplication(about, mail.jobTitle) && !(direct.length && !machine)) return null;
        if (mailing && (outcome === "auto" || !mentionsTitle(about, mail.jobTitle))) return null;
        // Anyone can claim to write from a company; what Gmail put in Spam counts only from the address that was written to.
        if (spam && !known) return null;
    }
    return {
        mail,
        reply: {
            ...base,
            outcome,
            from: (email.fromName || email.fromEmail).slice(0, 120),
            excerpt: excerptOf(words) || (email.hasAttachments ? `Sent ${email.attachmentNames[0]}` : ""),
        },
        block: stop && known,
    };
}

/**
 * Looks for answers that arrived since `since`, oldest first. `seen` are messages an earlier check opened. With `more`,
 * there was more to open than one check may; the rest is found by the next one, as long as it starts from the same time.
 */
export async function scanMailbox(mailbox: Mailbox, mails: SentMail[], { since, seen = [], own = "" }: { since: number; seen?: string[]; own?: string }) {
    const nothing = { answers: [] as Answer[], opened: [] as string[], more: false };
    if (!mails.length) return nothing;
    const base = `in:anywhere -in:trash -in:sent -in:drafts after:${Math.max(0, Math.floor(since / 1000) - 1)}`;
    const everything = await mailbox.list(base);
    if (!everything.length) return nothing;

    const threads = new Set(mails.flatMap((mail) => mail.threads));
    const whole = new Set(everything.filter((item) => threads.has(item.threadId)).map((item) => item.id));
    for (const item of await mailbox.list(`${base} ${NOTICES}`)) whole.add(item.id);
    const senders = [...new Set(mails.map((mail) => companyDomain(mail.to) || mail.to.toLowerCase()))];
    const fromCompany = new Set<string>();
    for (const some of chunks(senders, PER_SEARCH)) {
        for (const item of await mailbox.list(`${base} {${some.map((sender) => `from:${sender}`).join(" ")}}`)) fromCompany.add(item.id);
    }

    const addresses = new Set(mails.map((mail) => mail.to.toLowerCase()));
    const read = async (id: string) => {
        if (!whole.has(id)) {
            // A company's newsletters are told apart by their headers, so they are never opened.
            const head = await mailbox.get(id, "metadata");
            if (!head) return null;
            const { email } = parseMessage(head);
            if (isMailing(head) && !addresses.has(email.fromEmail) && !isAboutApplication(email.subject, "")) return null;
        }
        const message = await mailbox.get(id, "full");
        return message && readAnswer(message, mails, own);
    };

    const known = new Set(seen);
    const waiting = everything.map((item) => item.id).reverse().filter((id) => !known.has(id) && (whole.has(id) || fromCompany.has(id)));
    const opened = waiting.slice(0, MAX_OPENED);
    const answers: Answer[] = [];
    for (const some of chunks(opened, AT_ONCE)) {
        for (const answer of await Promise.all(some.map(read))) if (answer) answers.push(answer);
    }
    answers.sort((a, b) => a.reply.at.getTime() - b.reply.at.getTime());
    return { answers, opened, more: waiting.length > opened.length };
}
