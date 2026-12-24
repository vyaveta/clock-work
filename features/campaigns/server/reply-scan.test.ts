import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { GmailMessage } from "@/features/triggers/gmail-trigger/parse";
import { DAY_MS } from "../send-limits";
import { readAnswer, scanMailbox, type Mailbox, type SentMail } from "./reply-scan";

const START = Date.UTC(2026, 11, 14, 9);
const BODY = "Dear Hiring Team,\n\nI would like to apply for the Backend Engineer role. Could we set up a call this week?\n\nJane Doe";

const mail = (id: string, to: string, more: Partial<SentMail> = {}): SentMail => ({
    id, to, jobTitle: "Backend Engineer", subject: "Application for Backend Engineer", texts: [BODY], sentAt: START, threads: [`thread-${id}`], ...more,
});

type Incoming = { id: string; from: string; body?: string; subject?: string; thread?: string; at?: number; labels?: string[]; headers?: Record<string, string>; file?: string };
const message = ({ id, from, body = "", subject = "Re: Application for Backend Engineer", thread = `other-${id}`, at = START + DAY_MS, labels = ["INBOX"], headers = {}, file }: Incoming): GmailMessage => ({
    id, threadId: thread, labelIds: labels, internalDate: String(at),
    payload: {
        mimeType: "text/plain", filename: "",
        headers: [{ name: "From", value: from }, { name: "Subject", value: subject }, ...Object.entries(headers).map(([name, value]) => ({ name, value }))],
        body: { size: body.length, data: Buffer.from(body, "utf8").toString("base64url") },
        ...(file ? { mimeType: "multipart/mixed", body: { size: 0 }, parts: [{ mimeType: "application/pdf", filename: file, body: { size: 9, attachmentId: "a" } }] } : {}),
    },
});

/** A mailbox that answers searches the way Gmail does, and notes what was opened. */
function mailbox(messages: GmailMessage[]) {
    const opened: string[] = [];
    const searches: string[] = [];
    const header = (item: GmailMessage, name: string) => item.payload?.headers?.find((entry) => entry.name === name)?.value.toLowerCase() ?? "";
    const box: Mailbox = {
        async list(query) {
            searches.push(query);
            const after = Number(/after:(\d+)/.exec(query)?.[1]) * 1000;
            const any = [...(/\{(.*)\}/.exec(query)?.[1] ?? "").matchAll(/(from|subject):("[^"]+"|\S+)/g)].map((match) => [match[1], match[2].replace(/"/g, "")]);
            return messages
                .filter((item) => Number(item.internalDate) >= after && !item.labelIds?.some((label) => ["SENT", "DRAFT", "TRASH"].includes(label)))
                .filter((item) => !any.length || any.some(([field, value]) => header(item, field === "from" ? "From" : "Subject").includes(value)))
                .sort((a, b) => Number(b.internalDate) - Number(a.internalDate))
                .map((item) => ({ id: item.id, threadId: item.threadId! }));
        },
        async get(id, format) {
            if (format === "full") opened.push(id);
            const found = messages.find((item) => item.id === id) ?? null;
            return found && format === "metadata" ? { ...found, payload: { headers: found.payload?.headers } } : found;
        },
    };
    return { box, opened, searches };
}

describe("which email a message answers", () => {
    const acme = mail("acme", "hr@acme.com");
    const shop = mail("shop", "jobs@bigshop.com", { jobTitle: "Data Analyst", subject: "Application for Data Analyst" });
    const person = mail("person", "recruiter@gmail.com", { jobTitle: "Designer", subject: "Application for Designer" });
    const all = [acme, shop, person];
    const answer = (incoming: Incoming) => readAnswer(message(incoming), all, "jane@example.com");

    it("goes by the conversation, whoever answers and from wherever", () => {
        const found = answer({ id: "1", from: "Priya Rao <priya.rao@gmail.com>", thread: "thread-acme", body: "Are you free for a call tomorrow?" });
        assert.equal(found?.mail.id, "acme");
        assert.deepEqual(found?.reply, { at: new Date(START + DAY_MS), by: "app", messageId: "1", threadId: "thread-acme", outcome: "interview", from: "Priya Rao", excerpt: "Are you free for a call tomorrow?" });
        assert.equal(found?.block, false);
    });

    it("doesn't take our own words in the quote for theirs", () => {
        const quoted = BODY.split("\n").map((line) => `> ${line}`).join("\n");
        assert.equal(answer({ id: "1", from: "hr@acme.com", thread: "thread-acme", body: `Received, thanks.\n\nOn Mon, 14 Dec 2026 at 09:00, Jane Doe <jane@example.com> wrote:\n${quoted}` })?.reply.outcome, "replied");
    });

    it("goes by the address when they start a new conversation", () => {
        assert.equal(answer({ id: "1", from: "HR <hr@acme.com>", subject: "Your profile", body: "Not suitable." })?.reply.outcome, "rejected");
        assert.equal(answer({ id: "2", from: "Recruiter <recruiter@gmail.com>", subject: "Hello", body: "Can we talk on Monday?" })?.mail.id, "person");
        // A calendar or recruiting system writes for them and puts their address in Reply-To.
        assert.equal(answer({ id: "3", from: "Acme <invite@calendar-system.com>", subject: "Invitation: Interview with Jane", headers: { "Reply-To": "hr@acme.com" }, body: "Tuesday 3 pm" })?.reply.outcome, "interview");
    });

    it("goes by the company for a colleague, when it is about the application", () => {
        const found = answer({ id: "1", from: "Neha <neha@mail.acme.com>", subject: "Backend Engineer interview", body: "Could you come in on Tuesday?" });
        assert.equal(found?.mail.id, "acme");
        assert.equal(found?.reply.outcome, "interview");
        assert.equal(answer({ id: "2", from: "Neha <neha@acme.com>", subject: "Invoice 1234", body: "Please find our invoice." }), null);
    });

    it("leaves a shop's orders, codes and offers alone", () => {
        for (const [subject, body] of [
            ["Your order has shipped", "Your parcel arrives today. A coupon was applied."],
            ["Your one-time code", "123456 is your code. Do not share it."],
            ["Resume your membership", "Come back today, first month free."],
        ]) assert.equal(answer({ id: subject, from: "BigShop <no-reply@bigshop.com>", subject, body }), null, subject);
        const offers = { "List-Unsubscribe": "<https://bigshop.com/u>" };
        assert.equal(answer({ id: "n", from: "BigShop <news@bigshop.com>", subject: "We are hiring! Walk-in interviews on Saturday", body: "Join our interview drive.", headers: offers }), null);
        assert.equal(answer({ id: "y", from: "BigShop <careers@bigshop.com>", subject: "Your application for Data Analyst", body: "We regret to inform you that you were not selected.", headers: offers })?.reply.outcome, "rejected");
    });

    it("never matches strangers who share a mail service", () => {
        assert.equal(answer({ id: "1", from: "Someone <someone@gmail.com>", subject: "Interview", body: "Interview tomorrow at 3 pm for the role." }), null);
    });

    it("tells a machine from a person", () => {
        assert.equal(answer({ id: "1", from: "hr@acme.com", thread: "thread-acme", subject: "Automatic reply: Application for Backend Engineer", body: "I am on leave until Monday. Call me if it is urgent." })?.reply.outcome, "auto");
        assert.equal(answer({ id: "2", from: "hr@acme.com", thread: "thread-acme", body: "We received your application. Call us on 98450 12345 for anything urgent.", headers: { "Auto-Submitted": "auto-replied" } })?.reply.outcome, "auto");
        assert.equal(answer({ id: "3", from: "no-reply@acme.com", subject: "Thank you for your application", body: "We will review your application." })?.reply.outcome, "auto");
    });

    it("picks the job the message names when there are two at one company", () => {
        const first = mail("first", "hr@acme.com");
        const second = mail("second", "careers@acme.com", { jobTitle: "Product Manager", subject: "Application for Product Manager", sentAt: START + 3600_000 });
        const from = "Neha <neha@acme.com>";
        assert.equal(readAnswer(message({ id: "1", from, subject: "Backend Engineer opening", body: "Let's talk tomorrow about the role." }), [first, second])?.mail.id, "first");
        assert.equal(readAnswer(message({ id: "2", from, subject: "Your application", body: "Let's talk tomorrow." }), [first, second])?.mail.id, "second");
    });

    it("ignores our own messages, and mail from before ours was sent", () => {
        assert.equal(answer({ id: "1", from: "Jane <jane@example.com>", thread: "thread-acme", body: "Any news?" }), null);
        assert.equal(answer({ id: "2", from: "hr@acme.com", thread: "thread-acme", labels: ["SENT"], body: "Any news?" }), null);
        assert.equal(answer({ id: "3", from: "hr@acme.com", subject: "Interview", body: "Interview tomorrow", at: START - DAY_MS }), null);
    });

    it("flags what Gmail put in Spam, and only trusts the address that was written to there", () => {
        assert.equal(answer({ id: "1", from: "hr@acme.com", thread: "thread-acme", labels: ["SPAM"], body: "Are you free for a call tomorrow?" })?.reply.spam, true);
        assert.equal(answer({ id: "2", from: "Neha <neha@acme.com>", subject: "Interview for Backend Engineer", labels: ["SPAM"], body: "Send your bank details to book the interview." }), null);
    });

    it("notes a request to be left alone, and an answer that is only a file", () => {
        const stop = answer({ id: "1", from: "hr@acme.com", thread: "thread-acme", body: "Please stop emailing us." });
        assert.deepEqual([stop?.reply.outcome, stop?.block], ["rejected", true]);
        assert.equal(answer({ id: "2", from: "hr@acme.com", thread: "thread-acme", file: "form.pdf" })?.reply.excerpt, "Sent form.pdf");
    });
});

describe("emails that came back", () => {
    const acme = mail("acme", "hr@acme.com");
    const bounce = (more: Partial<Incoming> = {}, failed = "hr@acme.com") => message({
        id: "b", from: "Mail Delivery Subsystem <mailer-daemon@googlemail.com>", subject: "Delivery Status Notification (Failure)",
        body: `Your message wasn't delivered to ${failed} because the address couldn't be found.`, headers: { "X-Failed-Recipients": failed }, ...more,
    });

    it("belong to the conversation, or to the address they name", () => {
        const found = readAnswer(bounce({ thread: "thread-acme" }), [acme]);
        assert.deepEqual([found?.mail.id, found?.reply.outcome, found?.reply.excerpt, found?.block], ["acme", "bounced", "The address doesn't exist.", true]);
        assert.equal(readAnswer(bounce(), [acme])?.mail.id, "acme");
        assert.equal(readAnswer(bounce({}, "someone@else.com"), [acme]), null);
        // Weeks later it is about another email to them.
        assert.equal(readAnswer(bounce({ at: START + 20 * DAY_MS }), [acme]), null);
    });

    it("don't blame the address when their server passed it on to another", () => {
        const found = readAnswer(bounce({ thread: "thread-acme" }, "priya@acme.com"), [acme]);
        assert.deepEqual([found?.reply.excerpt, found?.block], ["Their server could not pass it on to priya@acme.com.", false]);
    });
});

describe("searching the mailbox", () => {
    const acme = mail("acme", "hr@acme.com");

    it("asks once when nothing arrived, and not at all without emails", async () => {
        const empty = mailbox([]);
        assert.deepEqual(await scanMailbox(empty.box, [acme], { since: START }), { answers: [], opened: [], more: false });
        assert.equal(empty.searches.length, 1);
        await scanMailbox(empty.box, [], { since: START });
        assert.equal(empty.searches.length, 1);
    });

    it("opens only what can be an answer, and never a company's newsletter", async () => {
        const { box, opened } = mailbox([
            message({ id: "private", from: "Mum <mum@home.net>", subject: "Dinner", body: "Sunday?" }),
            message({ id: "news", from: "Acme <news@acme.com>", subject: "Our winter sale", body: "50% off", headers: { "List-Unsubscribe": "<x>" } }),
            message({ id: "answer", from: "hr@acme.com", thread: "thread-acme", body: "Noted, thanks." }),
        ]);
        const { answers } = await scanMailbox(box, [acme], { since: START });
        assert.deepEqual(opened, ["answer"]);
        assert.deepEqual(answers.map((item) => item.reply.messageId), ["answer"]);
    });

    it("gives answers oldest first and skips those opened before", async () => {
        const messages = [
            message({ id: "late", from: "hr@acme.com", thread: "thread-acme", at: START + 3 * DAY_MS, body: "Not suitable." }),
            message({ id: "early", from: "hr@acme.com", thread: "thread-acme", at: START + DAY_MS, body: "Can we talk tomorrow?" }),
        ];
        assert.deepEqual((await scanMailbox(mailbox(messages).box, [acme], { since: START })).answers.map((item) => item.reply.messageId), ["early", "late"]);
        assert.deepEqual((await scanMailbox(mailbox(messages).box, [acme], { since: START, seen: ["early"] })).answers.map((item) => item.reply.messageId), ["late"]);
    });

    it("works off a pile in parts, the oldest first", async () => {
        const messages = Array.from({ length: 70 }, (_, index) => message({ id: `m${index}`, from: "hr@acme.com", thread: "thread-acme", at: START + (index + 1) * 1000, body: "Noted." }));
        const first = await scanMailbox(mailbox(messages).box, [acme], { since: START });
        assert.equal(first.more, true);
        assert.equal(first.opened[0], "m0");
        const second = await scanMailbox(mailbox(messages).box, [acme], { since: START, seen: first.opened });
        assert.equal(second.more, false);
        assert.equal(first.opened.length + second.opened.length, 70);
    });

    it("goes on when a message was deleted meanwhile", async () => {
        const { box } = mailbox([message({ id: "gone", from: "hr@acme.com", thread: "thread-acme" })]);
        const result = await scanMailbox({ ...box, get: async () => null }, [acme], { since: START });
        assert.deepEqual([result.answers.length, result.opened], [0, ["gone"]]);
    });

    it("searches for many companies in several searches", async () => {
        const mails = Array.from({ length: 95 }, (_, index) => mail(`c${index}`, `hr@company${index}.com`));
        const { box, searches } = mailbox([message({ id: "1", from: "hr@company94.com", subject: "Hello", body: "Can we talk tomorrow?" })]);
        const { answers } = await scanMailbox(box, mails, { since: START });
        assert.equal(answers[0]?.mail.id, "c94");
        // All mail, notices, and 95 companies in threes.
        assert.equal(searches.length, 5);
    });
});
