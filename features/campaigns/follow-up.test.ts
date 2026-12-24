import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { filterDrafts } from "./draft-filter";
import { followUpPrompt, followUpTemplate, quoteFirst, tidyFollowUp, withoutSignature } from "./follow-up";
import { canContact, openContacts } from "./job-rules";
import { NO_TITLE } from "./manual-job";
import { buildSignature, EMPTY_PROFILE, mergeDoNotContact } from "./profile";
import { groupByJob } from "./recipients";
import { headlineOf, jobName } from "./replies";
import { DAY_MS, planSends, SEND_LIMITS } from "./send-limits";
import type { CampaignJob } from "./types";

const signature = buildSignature({ ...EMPTY_PROFILE, name: "Jane Doe", phone: "+91 98765 43210", github: "https://github.com/jane" });
const first = {
    body: `Dear Priya,\n\nI am applying for the Backend Engineer role. I built a payment service that handles 2 million requests a day.\n\nI would love to talk.\n\n${signature}`,
    jobTitle: "Backend Engineer",
    company: "Acme",
};

describe("what the AI is given to write a follow-up", () => {
    it("is the first email without the phone number and the links", () => {
        const prompt = followUpPrompt(first);
        assert.match(prompt, /payment service/);
        assert.doesNotMatch(prompt, /98765|github/);
    });
    it("leaves a text without a sign-off as it is", () => {
        assert.equal(withoutSignature("Hello,\n\nI am interested."), "Hello,\n\nI am interested.");
    });
    it("cuts at the last sign-off, so a paragraph that only says thanks survives", () => {
        assert.equal(withoutSignature("Hello,\n\nThanks!\n\nI am interested.\n\nBest regards,\nJane"), "Hello,\n\nThanks!\n\nI am interested.");
    });
    it("says when the job has no title", () => {
        assert.equal(JSON.parse(followUpPrompt({ ...first, jobTitle: NO_TITLE })).role, "Not stated");
    });
});

describe("what the AI wrote", () => {
    it("keeps its greeting and loses its sign-off", () => {
        const text = tidyFollowUp("Dear Priya,\n\nIs there any news about the role?\n\nBest regards,\n[Your Name]", first);
        assert.equal(text, "Dear Priya,\n\nIs there any news about the role?");
    });
    it("gets the greeting of the first email when it has none", () => {
        const text = tidyFollowUp("I wanted to ask whether there is any news about the role.", first);
        assert.match(text, /^Dear Priya,\n\nI wanted to ask/);
    });
    it("keeps a greeting in another language", () => {
        const text = tidyFollowUp("Sehr geehrte Frau Weber,\n\ngibt es Neuigkeiten zu meiner Bewerbung?", { ...first, body: "Sehr geehrte Frau Weber,\n\nich bewerbe mich." });
        assert.match(text, /^Sehr geehrte Frau Weber,\n\n/);
        assert.doesNotMatch(text, /Hiring Team/);
    });
});

describe("a follow-up without an AI", () => {
    it("names the role and the company", () => {
        assert.match(followUpTemplate(first), /^Dear Priya,\n\nI recently wrote to you about the Backend Engineer role at Acme, and/);
    });
    it("says less when the job has no title or hides its company", () => {
        const text = followUpTemplate({ ...first, jobTitle: NO_TITLE, company: "Confidential" });
        assert.match(text, /about a role, and/);
        assert.doesNotMatch(text, /Confidential|Open position/);
    });
});

describe("the first email below a follow-up", () => {
    it("is quoted line by line under who wrote it and when", () => {
        assert.equal(
            quoteFirst("Dear Priya,\n\nI am applying.", "Jane Doe", new Date("2026-12-14T10:00:00Z")),
            "On 14 December 2026, Jane Doe wrote:\n\n> Dear Priya,\n>\n> I am applying.",
        );
    });
});

describe("the words of a notification", () => {
    const job = { jobTitle: "Backend Engineer", company: "Acme", email: "hr@acme.com" };
    it("says who did what", () => {
        assert.equal(headlineOf({ ...job, outcome: "interview" }), "Acme wants to talk about Backend Engineer");
        assert.equal(headlineOf({ ...job, outcome: "rejected" }), "Acme said no to Backend Engineer");
        assert.equal(headlineOf({ ...job, outcome: "replied" }), "Acme answered about Backend Engineer");
        assert.equal(headlineOf({ ...job, outcome: "bounced" }), "Your email to hr@acme.com came back");
    });
    it("uses the address when the company is hidden, and no title when there is none", () => {
        assert.equal(headlineOf({ ...job, company: "Confidential", jobTitle: NO_TITLE, outcome: "replied" }), "hr@acme.com answered");
    });
    it("names a job by what is known of it", () => {
        assert.equal(jobName(job), "Backend Engineer at Acme");
        assert.equal(jobName({ jobTitle: "Backend Engineer", company: "Confidential" }), "Backend Engineer");
        assert.equal(jobName({ jobTitle: NO_TITLE, company: "Acme" }), "Acme");
        assert.equal(jobName({ jobTitle: NO_TITLE, company: "Confidential" }), "A job");
    });
});

describe("follow-ups and the sending rules", () => {
    const now = Date.parse("2026-12-24T10:00:00Z");
    const history = [{ email: "hr@acme.com", company: "Acme", at: now - 8 * DAY_MS }];
    const to = { email: "hr@acme.com", company: "Acme" };
    it("may go to an address that was emailed before, which an application may not", () => {
        assert.equal(planSends([{ ...to, again: true }], history, [], now).accepted.length, 1);
        assert.equal(planSends([to], history, [], now).held[0].code, "address");
    });
    it("count toward the limit per company", () => {
        const full = Array.from({ length: SEND_LIMITS.perCompany }, (_, index) => ({ email: `hr${index}@acme.com`, company: "Acme", at: now - 5 * DAY_MS }));
        assert.equal(planSends([{ ...to, again: true }], full, [], now).held[0].code, "company");
    });
    it("never go to an address on the Never email list", () => {
        assert.equal(planSends([{ ...to, again: true }], history, ["hr@acme.com"], now, Math.random, { anyway: true }).held[0].code, "blocked");
    });
});

describe("follow-ups on Review drafts", () => {
    const application = { _id: "a", jobId: "1" };
    const followUp = { _id: "a:follow-up", jobId: "1", kind: "follow_up" };
    it("have a card of their own, also next to a draft for the same job", () => {
        assert.deepEqual(groupByJob([application, followUp]).map(({ draft, extras }) => [draft._id, extras.length]), [["a", 0], ["a:follow-up", 0]]);
        assert.equal(groupByJob([application, { _id: "b", jobId: "1" }]).length, 1);
    });
    it("can be shown on their own", () => {
        const draft = { id: "a", jobTitle: "Backend Engineer", company: "Acme", contactEmail: "hr@acme.com", choices: ["hr@acme.com"], emailed: [], subject: "", body: "", error: "" };
        const drafts = [{ ...draft, followUp: null }, { ...draft, id: "b", followUp: { sentAt: "" } }];
        assert.deepEqual(filterDrafts(drafts, "", "follow_up").map((item) => item.id), ["b"]);
    });
});

describe("which jobs can still be emailed", () => {
    const job = (stage: CampaignJob["stage"], ...contacts: CampaignJob["contacts"]) => ({ stage, contacts }) as CampaignJob;
    const fresh = { email: "jobs@acme.com", status: "new" as const };
    const bounced = { email: "hr@acme.com", status: "bounced" as const };
    it("is not one that was answered", () => {
        for (const stage of ["sent", "interview", "replied", "rejected", "working"] as const) assert.equal(canContact(job(stage, fresh)), false, stage);
    });
    it("is one whose email came back, while it has another address", () => {
        assert.equal(canContact(job("bounced", bounced, fresh)), true);
        assert.equal(canContact(job("bounced", bounced)), false);
        assert.deepEqual(openContacts(job("bounced", bounced, fresh)), [fresh]);
    });
});

describe("saving the Never email list while the app adds to it", () => {
    it("keeps an address the app added after the form was opened", () => {
        const merged = mergeDoNotContact({ edited: "acme.com\nbeta.com", was: "acme.com", saved: "acme.com\nhr@gone.com" });
        assert.deepEqual(merged.split("\n").sort(), ["acme.com", "beta.com", "hr@gone.com"]);
    });
    it("lets the person take one off", () => {
        assert.equal(mergeDoNotContact({ edited: "", was: "hr@gone.com", saved: "hr@gone.com" }).trim(), "");
    });
});
