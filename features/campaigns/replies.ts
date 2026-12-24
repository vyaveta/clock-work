/**
 * What came back for a job email: which outcomes there are, what they are called, and when a follow-up is due. Pure, so
 * the campaign page, the background check and the tests read the same rules. Reading a message is in reply-text.ts and
 * server/delivery-failure.ts, finding the messages in server/reply-scan.ts. See documentation/JOB_REPLIES.md.
 */
import { isUnnamedCompany } from "@/features/executions/components/hr-email-finder/contacts";
import { NO_TITLE } from "./manual-job";
import { DAY_MS } from "./send-limits";

/** `auto`: only a machine answered so far ("out of office", "we received your application"). It doesn't count as an answer. */
export type ReplyOutcome = "interview" | "replied" | "rejected" | "bounced" | "auto";

export const OUTCOME_LABEL: Record<ReplyOutcome, string> = {
    interview: "Interview",
    replied: "Replied",
    rejected: "Rejected",
    bounced: "Bounced",
    auto: "Automatic reply",
};

/** What came back for one email, stored with it (`reply` in outreach_drafts). */
export type MailReply = {
    outcome: ReplyOutcome;
    /** When it arrived, or when the person noted it. */
    at: Date;
    /** Who decided the outcome. One the person chose is never changed by the app. */
    by: "app" | "you";
    /** Who answered: a name, or the address when the message has none. */
    from?: string;
    /** The first words of the answer. For a bounce, why it came back. */
    excerpt?: string;
    messageId?: string;
    threadId?: string;
    /** Gmail had put it in Spam. */
    spam?: boolean;
    /** The address went on the Never email list because of it: it doesn't exist, or they asked to be left alone. */
    blocked?: boolean;
};

/** Whether this email got an answer (or came back), so no follow-up is due. An automatic reply is not one. */
export const isAnswered = (reply?: Pick<MailReply, "outcome"> | null) => Boolean(reply && reply.outcome !== "auto");

const isDecided = (outcome: ReplyOutcome) => outcome === "interview" || outcome === "rejected";

/**
 * What to store when another message arrives for an email, or null when it changes nothing. The latest answer from a
 * person is the one shown, and three things hold: an outcome the person chose stays, "Thanks, see you then" after an
 * invitation doesn't undo the interview, and neither a machine nor a late bounce replaces an answer.
 */
export function mergeReply(current: MailReply | null | undefined, next: MailReply): MailReply | null {
    if (!current) return next;
    if (current.messageId && current.messageId === next.messageId) return null;
    if (next.outcome === "auto") return null;
    if (next.outcome === "bounced") return current.outcome === "auto" ? next : null;
    if (current.outcome === "auto") return next;
    if (new Date(next.at).getTime() < new Date(current.at).getTime()) return null;
    if (current.by === "you") return { ...next, outcome: current.outcome, by: "you" };
    if (isDecided(current.outcome) && !isDecided(next.outcome)) return { ...next, outcome: current.outcome };
    return next;
}

const roleOf = (jobTitle: string) => (jobTitle && jobTitle !== NO_TITLE ? jobTitle.trim() : "");

/** "Backend Engineer at Acme", with the half that is known when a job lacks a title or a company. */
export const jobName = ({ jobTitle, company }: { jobTitle: string; company: string }) =>
    [roleOf(jobTitle), isUnnamedCompany(company) ? "" : company.trim()].filter(Boolean).join(" at ") || "A job";

/** One line that says what happened, for a notification: "Acme wants to talk about Backend Engineer". */
export function headlineOf({ outcome, jobTitle, company, email }: { outcome: ReplyOutcome; jobTitle: string; company: string; email: string }) {
    const who = isUnnamedCompany(company) ? email : company.trim();
    const role = roleOf(jobTitle);
    if (outcome === "bounced") return `Your email to ${email} came back`;
    if (outcome === "interview") return `${who} wants to talk${role && ` about ${role}`}`;
    if (outcome === "rejected") return `${who} said no${role && ` to ${role}`}`;
    return `${who} answered${role && ` about ${role}`}`;
}

/**
 * What the emails of one job came to: the best news there is, and "bounced" only when every one of them came back. A
 * job gets one email; older ones may have had one per address.
 */
export function jobOutcome(outcomes: (ReplyOutcome | null | undefined)[]): Exclude<ReplyOutcome, "auto"> | null {
    for (const outcome of ["interview", "replied", "rejected"] as const) if (outcomes.includes(outcome)) return outcome;
    return outcomes.length > 0 && outcomes.every((outcome) => outcome === "bounced") ? "bounced" : null;
}

/** Outcomes a person can choose themselves; `none` takes back a wrong one. */
export const CHOICES = ["none", "replied", "interview", "rejected"] as const;
export type OutcomeChoice = (typeof CHOICES)[number];
export const parseChoice = (value: unknown): OutcomeChoice | null => CHOICES.find((choice) => choice === value) ?? null;

export const FOLLOW_UP = {
    /** Days without an answer before a follow-up is written, until the person chooses otherwise. */
    days: 7,
    /** How long after it was due an email is still followed up. Turning this on doesn't bring back applications from months ago. */
    windowDays: 21,
    /** At most this many are written at a time and in a day, to stay inside a free AI plan. The rest follow. */
    perCheck: 5,
    perDay: 15,
};

/** The days a person can choose from. 0 stands for never. */
export const FOLLOW_UP_DAYS = [3, 5, 7, 10, 14];
export const parseFollowUpDays = (value: unknown) => (value === 0 || FOLLOW_UP_DAYS.includes(value as number) ? value as number : null);

/** Whether an email is due a follow-up: long enough without an answer, not too long ago, and never followed up before. */
export function followUpDue(mail: { sentAt: number; reply?: Pick<MailReply, "outcome"> | null; followUpAt?: unknown }, days: number, now: number) {
    if (days <= 0 || mail.followUpAt || isAnswered(mail.reply)) return false;
    const age = now - mail.sentAt;
    return age >= days * DAY_MS && age <= (days + FOLLOW_UP.windowDays) * DAY_MS;
}

/** The subject of an answer to an email. Gmail keeps it in the conversation only when the subject is the same. */
export const replySubject = (subject: string) => `Re: ${bareSubject(subject)}`;

/** A subject without the "Re:" and "Fwd:" in front, on one line. */
export const bareSubject = (subject: string) => subject.replace(/\s+/g, " ").trim().replace(/^(?:(?:re|fwd?|aw|sv|antw)\s*:\s*)+/i, "");

export const sameSubject = (a: string, b: string) => bareSubject(a).toLowerCase() === bareSubject(b).toLowerCase();

/** The conversation in Gmail, or "" when it isn't known. */
export const gmailLink = (threadId?: string, spam = false) =>
    (threadId && /^[a-z0-9]+$/i.test(threadId) ? `https://mail.google.com/mail/u/0/#${spam ? "spam" : "all"}/${threadId}` : "");
