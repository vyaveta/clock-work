import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DAY_MS } from "./send-limits";
import { FOLLOW_UP, followUpDue, gmailLink, jobOutcome, mergeReply, parseChoice, parseFollowUpDays, replySubject, sameSubject, type MailReply, type ReplyOutcome } from "./replies";
import { excerptOf, isAboutApplication, looksAutomatic, ownWords, sortReply } from "./reply-text";

/** The email that was sent, asking for a call the way the app's own emails do. */
const SENT = `Dear Hiring Team,

I came across the Backend Engineer role at Acme and I would like to apply. Your work on payment systems matches what I have done for the past three years.

I built an order service in Node.js that handles two million requests a day, and cut its hosting bill by a third.

Could we set up a short call this week? My resume is attached.

Best regards,
Jane Doe
+91 98765 43210
LinkedIn: https://linkedin.com/in/janedoe`;

const quoted = SENT.split("\n").map((line) => `> ${line}`.trimEnd()).join("\n");

describe("what they wrote themselves", () => {
    it("leaves out the quoted email in a Gmail answer", () => {
        const body = `Hi Jane,\n\nThanks, we will look at it.\n\nOn Mon, 21 Dec 2026 at 10:00, Jane Doe <jane@example.com> wrote:\n\n${quoted}`;
        assert.equal(ownWords(body, SENT), "Hi Jane,\n\nThanks, we will look at it.");
    });

    it("finds the line that says who wrote, broken over two lines", () => {
        const body = `Noted.\n\nOn Mon, 21 Dec 2026 at 10:00, Jane Doe With A Long Name <\njane.with.a.long.address@example.com> wrote:\n\n${quoted}`;
        assert.equal(ownWords(body, SENT), "Noted.");
    });

    it("leaves out the quoted email in an Outlook answer, which has no marks", () => {
        const body = `Thank you for your mail.\n\nRegards,\nPriya\n\n________________________________\nFrom: Jane Doe <jane@example.com>\nSent: Monday, December 21, 2026 10:00 AM\nTo: HR <hr@acme.com>\nSubject: Application for Backend Engineer\n\n${SENT}`;
        assert.equal(ownWords(body, SENT).replace(/_+/g, "").trim(), "Thank you for your mail.\n\nRegards,\nPriya");
    });

    it("cuts at an original message line, and at a header on one line", () => {
        assert.equal(ownWords(`Got it.\n\n-----Original Message-----\n${SENT}`, SENT), "Got it.");
        assert.equal(ownWords(`Got it.\n\nFrom: Jane Doe <jane@example.com> Sent: 21 December 2026 10:00 To: hr@acme.com\n${SENT}`, SENT), "Got it.");
    });

    it("keeps an answer written below the quote", () => {
        const body = `On Mon, 21 Dec 2026 at 10:00, Jane Doe <jane@example.com> wrote:\n${quoted}\n\nThe role is still open.`;
        assert.equal(ownWords(body, SENT), "The role is still open.");
    });

    it("drops our own lines even when nothing marks them as a quote", () => {
        const body = `Sorry, wrong address.\n\n${SENT}`;
        const words = ownWords(body, SENT);
        assert.match(words, /^Sorry, wrong address\./);
        assert.doesNotMatch(words, /set up a short call/);
    });

    it("knows the line in other languages", () => {
        for (const line of [
            "Am Mo., 21. Dez. 2026 um 10:00 Uhr schrieb Jane Doe <jane@example.com>:",
            "Op ma 21 dec. 2026 om 10:00 schreef Jane Doe <jane@example.com>:",
            "Le lun. 21 déc. 2026 à 10:00, Jane Doe <jane@example.com> a écrit :",
            "El lun, 21 dic 2026 a las 10:00, Jane Doe (<jane@example.com>) escribió:",
            "Jane Doe <jane@example.com> wrote:",
        ]) assert.equal(ownWords(`Danke.\n\n${line}\n${SENT}`, SENT), "Danke.");
    });

    it("stops at a signature and skips a phone's own line", () => {
        assert.equal(ownWords("Call me tomorrow.\nSent from my iPhone\n\n-- \nPriya\nScroll through our jobs", SENT), "Call me tomorrow.");
    });
});

/** Sorted as the scan does it: the quoted email is taken out first. */
const outcomeOf = (text: string, options: { automatic?: boolean; subject?: string } = {}) =>
    sortReply({ words: ownWords(`${text}\n\nOn Mon, 21 Dec 2026 at 10:00, Jane Doe <jane@example.com> wrote:\n\n${quoted}`, SENT), ...options }).outcome;

const check = (expected: ReplyOutcome, texts: string[], options: { automatic?: boolean } = {}) => {
    for (const text of texts) it(text.replace(/\s+/g, " ").slice(0, 90), () => assert.equal(outcomeOf(text, options), expected));
};

describe("they want to talk", () => check("interview", [
    "Hi Jane,\n\nThanks for reaching out. We would like to invite you for an interview on Tuesday at 3 PM.\n\nRegards,\nPriya",
    "Hi Jane, are you available for a quick call tomorrow?",
    "Can we connect on Monday around 11?",
    "Please share your availability for a 30 minute discussion with our tech lead.",
    "Your interview has been scheduled for 23 December at 4:00 PM IST. Join here: https://meet.google.com/abc-defg-hij",
    "Congratulations! Your profile has been shortlisted for the next round.",
    "You have been shortlisted. Kindly complete the attached assignment within three days.",
    "Please call me on 98450 12345.",
    "Our HR will call you today evening.",
    "Let me know a convenient time to speak this week.",
    "Kindly come to our office on Friday at 10 am with your documents.",
    "We'd love to chat more about your experience. Here is my calendar: https://calendly.com/priya-acme/30min",
    "Please take the online test on HackerRank before Sunday. The link is valid for 48 hours.",
    "I liked your profile. When are you free to talk?",
    "Would you be available for a telephonic interview tomorrow between 2 and 4?",
    "Unfortunately I am travelling on Tuesday. Could we meet on Thursday instead?",
    "The backend position has been filled, but we have another opening on our platform team. Are you free for a call on Tuesday?",
    "Dear candidate, walk-in interview on 28th December, 10 AM to 2 PM at our Bengaluru office.",
    "We are pleased to offer you the position of Backend Engineer. The offer letter is attached.",
    "Your profile matches what we need. Let us know when you can talk.",
]));

describe("they said no", () => check("rejected", [
    "Thank you for your interest in Acme. Unfortunately, we have decided to move forward with other candidates.",
    "Dear Jane,\n\nAfter careful consideration, we will not be moving forward with your application at this time. We wish you all the best in your job search.",
    "We regret to inform you that your application was not successful on this occasion.",
    "The position has already been filled.",
    "Sorry, this role is closed now.",
    "We don't have any openings at the moment.",
    "Currently we do not have any suitable openings. We will keep your resume in our database for future requirements.",
    "We are not hiring right now.",
    "Your profile does not match our requirements.",
    "Unfortunately you have not been shortlisted for this role.",
    "We have gone ahead with another candidate for this position. All the best for your future endeavours.",
    "Hi Jane, I don't think you're the right fit for this role as we need someone with 8+ years.",
    "We're not considering freshers for this position.",
    "This requirement is on hold, the job is on hold until next quarter.",
    "Not interested, thanks.",
    "We won't be taking your application further.",
    "Thanks, but we have decided not to proceed with your candidature.",
    "While your background is impressive, we have chosen a candidate whose experience more closely matches our needs.",
    "Thank you for taking the time to interview with us. We have decided not to move ahead.",
    "No vacancy.",
    "The role has been put on hold.",
]));

describe("an answer that is neither", () => check("replied", [
    "Hi Jane, thanks for your email. I have forwarded it to the hiring manager.",
    "Please share your current CTC, expected CTC and notice period.",
    "Can you send me your updated resume in Word format?",
    "We do not accept applications by email. Please apply on our careers page: https://acme.com/careers",
    "Noted.",
    "Thanks for applying. We will get back to you.",
    "Which location do you prefer, Pune or Bengaluru?",
    "What is the earliest you are available to join?",
    "Is the salary range of 12 to 15 LPA fine with you?",
    "I am not the right person for this, please write to careers@acme.com.",
    "We have received your application. If your profile is suitable, we will contact you to schedule an interview.",
    "Our team will review your resume and only shortlisted candidates will be called for an interview.",
    "We have no doubt you would be great for the position. Which team interests you most?",
    "We have not yet shortlisted anyone. I will write next week.",
    "Feel free to connect with me on LinkedIn.",
]));

describe("a machine answered", () => check("auto", [
    "Thank you for contacting Acme HR. We have received your application and will review it shortly.",
    "I am out of the office until 4 January with limited access to email. For anything urgent please call me on 98450 12345.",
    "Due to the high volume of applications, we regret that only shortlisted candidates will be contacted.",
    "If you do not hear from us within two weeks, please consider your application unsuccessful.",
    "I am on leave and will be available from Monday. Please contact Ravi for interviews.",
    "Thanks for writing to us. Our recruiters read every mail. If your qualifications match, someone will reach out to schedule a call.",
    "We regret that we are unable to respond to every application individually.",
], { automatic: true }));

describe("a system that gives a clear answer", () => {
    check("rejected", [
        "Thank you for applying for Backend Engineer at Acme. After reviewing your application, we have decided to move forward with other candidates.",
        "The position you applied for has been filled.",
    ], { automatic: true });
    check("interview", [
        "Hi Jane, you are invited to an interview for Backend Engineer. Choose a slot below.",
        "Your interview is confirmed for 24 December, 3:00 PM.",
        "Please complete the coding challenge within 5 days.",
    ], { automatic: true });
});

describe("asked to be left alone", () => {
    for (const text of ["Please stop emailing me.", "Do not contact us again.", "Kindly remove my address from your mailing list.", "Unsubscribe", "Please don't mail this id."]) {
        it(text, () => assert.deepEqual(sortReply({ words: text }), { outcome: "rejected", stop: true }));
    }
    for (const text of [
        "Please do not contact the hiring manager directly. Apply on our site.",
        "Don't hesitate to write to me.",
        "Thanks for your mail! We are a small team and read everything. You can unsubscribe from our hiring newsletter below at any time.",
    ]) it(`not: ${text.slice(0, 50)}`, () => assert.equal(sortReply({ words: text }).stop, false));
});

describe("their own subject counts", () => {
    it("reads an invitation in it", () => {
        assert.equal(sortReply({ words: "Details below.", subject: "Invitation: Interview with Jane Doe @ Tue 22 Dec 2026 3pm" }).outcome, "interview");
        assert.equal(sortReply({ words: "Details below.", subject: "Interview invitation - Backend Engineer", automatic: true }).outcome, "interview");
        assert.equal(sortReply({ words: "Details below." }).outcome, "replied");
    });
});

describe("signs of a machine in the text", () => {
    it("knows them", () => {
        assert.ok(looksAutomatic("Automatic reply: Application for Backend Engineer", "Hello"));
        assert.ok(looksAutomatic("Out of office Re: Application", "Hello"));
        assert.ok(looksAutomatic("Re: Application", "This is an automated message. Please do not reply."));
        assert.ok(looksAutomatic("Re: Application", "Please do not reply to this email."));
    });
    it("doesn't see them in what people write", () => {
        assert.ok(!looksAutomatic("Re: Application", "Hi Jane, I was out of office last week. Are you still looking?"));
        assert.ok(!looksAutomatic("Office visit", "Come over on Monday."));
        assert.ok(!looksAutomatic("Re: Application", "We need someone who has automated reports."));
    });
});

describe("the first words of an answer", () => {
    it("skips a greeting on its own line and cuts at the end", () => {
        assert.equal(excerptOf("Hi Jane,\n\nThanks for your mail.\nWe will call you."), "Thanks for your mail. We will call you.");
        assert.equal(excerptOf("Dear Ms Doe\n\nThanks."), "Thanks.");
        assert.equal(excerptOf("Hi Jane, can we talk tomorrow?\n\nPriya"), "Hi Jane, can we talk tomorrow? Priya");
        assert.equal(excerptOf("Hello"), "Hello");
        assert.equal(excerptOf("word ".repeat(200)).length, 280);
        assert.equal(excerptOf(""), "");
    });
});

describe("mail from the same company that is not in the conversation", () => {
    it("counts only when it is about the application", () => {
        assert.ok(isAboutApplication("Interview for Backend Engineer\nHi Jane", "Backend Engineer"));
        assert.ok(isAboutApplication("Your application to Acme", "Backend Engineer"));
        assert.ok(isAboutApplication("About the data analyst (pune) seat", "Data Analyst (Pune)"));
        assert.ok(!isAboutApplication("Your order has shipped. Track your parcel.", "Backend Engineer"));
        assert.ok(!isAboutApplication("50% off everything this weekend", "Open position"));
        assert.ok(!isAboutApplication("Your OTP is 123456", "HR"));
    });
});

describe("what is kept when more arrives", () => {
    const at = (hours: number) => new Date(Date.UTC(2026, 11, 21, hours));
    const reply = (outcome: ReplyOutcome, hours: number, more: Partial<MailReply> = {}): MailReply => ({ outcome, at: at(hours), by: "app", messageId: `${outcome}-${hours}`, ...more });

    it("takes the first message, and never the same one twice", () => {
        const first = reply("replied", 1);
        assert.equal(mergeReply(undefined, first), first);
        assert.equal(mergeReply(first, { ...first, outcome: "interview" }), null);
    });
    it("lets a person's answer replace an automatic one, never the other way", () => {
        assert.equal(mergeReply(reply("auto", 1), reply("replied", 2))?.outcome, "replied");
        assert.equal(mergeReply(reply("replied", 1), reply("auto", 2)), null);
        assert.equal(mergeReply(reply("auto", 1), reply("auto", 2)), null);
    });
    it("keeps an interview when they write again, and shows the newer words", () => {
        const merged = mergeReply(reply("interview", 1, { excerpt: "Tuesday?" }), reply("replied", 2, { excerpt: "See you then" }));
        assert.equal(merged?.outcome, "interview");
        assert.equal(merged?.excerpt, "See you then");
    });
    it("lets a later no undo an interview, and a later invitation undo a no", () => {
        assert.equal(mergeReply(reply("interview", 1), reply("rejected", 2))?.outcome, "rejected");
        assert.equal(mergeReply(reply("rejected", 1), reply("interview", 2))?.outcome, "interview");
    });
    it("ignores an older answer that turns up late", () => {
        assert.equal(mergeReply(reply("rejected", 5), reply("interview", 2)), null);
    });
    it("never lets a bounce replace an answer, but does let it replace an automatic reply", () => {
        assert.equal(mergeReply(reply("replied", 1), reply("bounced", 2)), null);
        assert.equal(mergeReply(reply("auto", 1), reply("bounced", 2))?.outcome, "bounced");
        assert.equal(mergeReply(reply("bounced", 1), reply("replied", 2))?.outcome, "replied");
    });
    it("keeps the outcome the person chose", () => {
        const merged = mergeReply(reply("replied", 1, { by: "you" }), reply("rejected", 2, { excerpt: "Sorry" }));
        assert.deepEqual([merged?.outcome, merged?.by, merged?.excerpt], ["replied", "you", "Sorry"]);
    });
    it("reads dates that come back from the database as text", () => {
        const stored = JSON.parse(JSON.stringify(reply("replied", 5))) as MailReply;
        assert.equal(mergeReply(stored, reply("rejected", 2)), null);
        assert.equal(mergeReply(stored, reply("rejected", 6))?.outcome, "rejected");
    });
});

describe("one job, several emails", () => {
    it("shows the best news, and bounced only when all came back", () => {
        assert.equal(jobOutcome(["bounced", "interview"]), "interview");
        assert.equal(jobOutcome(["rejected", "replied"]), "replied");
        assert.equal(jobOutcome(["bounced", null]), null);
        assert.equal(jobOutcome(["bounced", "bounced"]), "bounced");
        assert.equal(jobOutcome(["auto"]), null);
        assert.equal(jobOutcome([]), null);
    });
});

describe("when a follow-up is due", () => {
    const now = Date.UTC(2026, 11, 24);
    const sent = (days: number, more = {}) => ({ sentAt: now - days * DAY_MS, ...more });

    it("waits the chosen days and stops after the window", () => {
        assert.equal(followUpDue(sent(6.9), 7, now), false);
        assert.equal(followUpDue(sent(7), 7, now), true);
        assert.equal(followUpDue(sent(7 + FOLLOW_UP.windowDays), 7, now), true);
        assert.equal(followUpDue(sent(7.1 + FOLLOW_UP.windowDays), 7, now), false);
        assert.equal(followUpDue(sent(3), 3, now), true);
    });
    it("is never due after an answer, a bounce or an earlier follow-up, or when turned off", () => {
        for (const outcome of ["replied", "interview", "rejected", "bounced"] as const) assert.equal(followUpDue(sent(8, { reply: { outcome } }), 7, now), false);
        assert.equal(followUpDue(sent(8, { reply: { outcome: "auto" } }), 7, now), true);
        assert.equal(followUpDue(sent(8, { followUpAt: new Date() }), 7, now), false);
        assert.equal(followUpDue(sent(8), 0, now), false);
    });
});

describe("small checks", () => {
    it("writes the subject of a follow-up so Gmail keeps the conversation", () => {
        assert.equal(replySubject("Application for Backend Engineer"), "Re: Application for Backend Engineer");
        assert.equal(replySubject("Re: RE: Hello\n there"), "Re: Hello there");
        assert.ok(sameSubject("Re: Application", "application "));
        assert.ok(!sameSubject("Re: Application", "Interview"));
        assert.equal(replySubject("Research engineer"), "Re: Research engineer");
    });
    it("only takes choices and days it offers", () => {
        assert.equal(parseChoice("interview"), "interview");
        assert.equal(parseChoice("bounced"), null);
        assert.equal(parseChoice({}), null);
        assert.equal(parseFollowUpDays(7), 7);
        assert.equal(parseFollowUpDays(0), 0);
        assert.equal(parseFollowUpDays("7"), null);
        assert.equal(parseFollowUpDays(6), null);
    });
    it("links to the conversation, in Spam when it is there", () => {
        assert.equal(gmailLink("193f0a2b3c4d5e6f"), "https://mail.google.com/mail/u/0/#all/193f0a2b3c4d5e6f");
        assert.equal(gmailLink("193f0a2b3c4d5e6f", true), "https://mail.google.com/mail/u/0/#spam/193f0a2b3c4d5e6f");
        assert.equal(gmailLink(undefined), "");
        assert.equal(gmailLink("a/../../x"), "");
    });
});
