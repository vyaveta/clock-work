import "server-only";
import type { OutreachDraft } from "@/lib/outreach";
import { gmailLink } from "../replies";
import { currentReason } from "../send-limits";
import type { JobMail } from "../types";

/** The parts of a stored email the campaign page shows. Its text is not one of them: it is the bulk of an email. */
export type MailRow = Pick<OutreachDraft, "_id" | "jobId" | "contactEmail" | "status" | "error" | "updatedAt" | "sentAt" | "sendAt" | "reply" | "kind" | "followsUp">;
export const MAIL_FIELDS = { jobId: 1, contactEmail: 1, status: 1, error: 1, updatedAt: 1, sentAt: 1, sendAt: 1, reply: 1, kind: 1, followsUp: 1 } as const;

function followUpState(draft: MailRow): NonNullable<JobMail["followUp"]>["state"] {
    if (draft.status === "drafted") return "ready";
    // Only an email that is to go out has a time for it.
    if (draft.status === "queued") return draft.sendAt ? "sending" : "writing";
    return draft.status;
}

/** An email that was sent, with what came back and its follow-up, as plain values for a client component. */
export function toJobMail(mail: MailRow, followUp?: MailRow): JobMail {
    const { reply } = mail;
    return {
        id: mail._id,
        to: mail.contactEmail,
        sentAt: new Date(mail.sentAt ?? mail.updatedAt).toISOString(),
        reply: reply ? {
            outcome: reply.outcome, by: reply.by, from: reply.from, excerpt: reply.excerpt, spam: reply.spam, blocked: reply.blocked,
            at: new Date(reply.at).toISOString(), link: gmailLink(reply.threadId, reply.spam),
        } : null,
        followUp: followUp ? { state: followUpState(followUp), at: new Date(followUp.sentAt ?? followUp.updatedAt).toISOString(), error: currentReason(followUp.error) } : null,
    };
}
