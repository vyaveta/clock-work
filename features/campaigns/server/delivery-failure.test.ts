import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { GmailMessage, GmailPart } from "@/features/triggers/gmail-trigger/parse";
import { readDeliveryFailure } from "./delivery-failure";

const encode = (text: string) => Buffer.from(text, "utf8").toString("base64url");
const text = (body: string, mimeType = "text/plain"): GmailPart => ({ mimeType, filename: "", headers: [{ name: "Content-Type", value: `${mimeType}; charset="UTF-8"` }], body: { size: body.length, data: encode(body) } });

/** Our own email inside the notice. Its words must not be mistaken for the reason. */
const returned: GmailPart = {
    mimeType: "message/rfc822", filename: "", headers: [{ name: "Content-Type", value: "message/rfc822" }], body: { size: 0 },
    parts: [text("I wrote the spam filter and the privacy policy page. The user does not exist error is fixed. jane@example.com")],
};
/** The report as text inside the part, as some senders come through. */
const reportText = (lines: string): GmailPart => ({ mimeType: "message/delivery-status", filename: "", body: { size: lines.length, data: encode(lines) } });
/** The report as headers of inner parts. */
const reportParts = (fields: Record<string, string>): GmailPart => ({
    mimeType: "message/delivery-status", filename: "", body: { size: 0 },
    parts: [
        { mimeType: "text/plain", filename: "", headers: [{ name: "Reporting-MTA", value: "dns; googlemail.com" }], body: { size: 0 } },
        { mimeType: "text/plain", filename: "", headers: Object.entries(fields).map(([name, value]) => ({ name, value })), body: { size: 0 } },
    ],
});

function notice({ from = "Mail Delivery Subsystem <mailer-daemon@googlemail.com>", subject = "Delivery Status Notification (Failure)", type = "multipart/report; boundary=\"x\"; report-type=delivery-status", failed, parts }: {
    from?: string; subject?: string; type?: string; failed?: string; parts: GmailPart[];
}): GmailMessage {
    return {
        id: "m1", threadId: "t1", labelIds: ["INBOX"], internalDate: String(Date.UTC(2026, 11, 21)),
        payload: {
            mimeType: type.split(";")[0],
            filename: "",
            headers: [{ name: "From", value: from }, { name: "To", value: "jane@example.com" }, { name: "Subject", value: subject }, { name: "Content-Type", value: type }, ...(failed ? [{ name: "X-Failed-Recipients", value: failed }] : [])],
            body: parts.length === 1 && !type.startsWith("multipart") ? parts[0].body : { size: 0 },
            ...(type.startsWith("multipart") ? { parts } : {}),
        },
    };
}

describe("Gmail's notices", () => {
    const missing = "** Address not found **\n\nYour message wasn't delivered to hr@acme.com because the address couldn't be found, or is unable to receive mail.\n\nThe response was:\n\n550 5.1.1 The email account that you tried to reach does not exist.";

    it("reads an address that doesn't exist, however the report comes through", () => {
        const fields = { "Final-Recipient": "rfc822; hr@acme.com", Action: "failed", Status: "5.1.1", "Diagnostic-Code": "smtp; 550-5.1.1 The email account that you tried to reach does not exist." };
        const lines = `Reporting-MTA: dns; googlemail.com\n\n${Object.entries(fields).map(([name, value]) => `${name}: ${value}`).join("\n")}\n`;
        const expected = { recipients: ["hr@acme.com"], badAddress: true, reason: "The address doesn't exist." };
        assert.deepEqual(readDeliveryFailure(notice({ failed: "hr@acme.com", parts: [text(missing), reportParts(fields), returned] })), expected);
        assert.deepEqual(readDeliveryFailure(notice({ parts: [text(missing), reportText(lines), returned] })), expected);
        // Only an id for the report, no content: the header and the words are enough.
        assert.deepEqual(readDeliveryFailure(notice({ failed: "hr@acme.com", parts: [text(missing), { mimeType: "message/delivery-status", filename: "", body: { size: 300, attachmentId: "a" } }, returned] })), expected);
        // Not even the header.
        assert.deepEqual(readDeliveryFailure(notice({ parts: [text(missing)] })), expected);
    });

    it("reads a domain that doesn't exist", () => {
        const failure = readDeliveryFailure(notice({ failed: "hr@acmee.com", parts: [text("** Address not found **\n\nYour message wasn't delivered to hr@acmee.com because the domain acmee.com couldn't be found. Check for typos or unnecessary spaces and try again.\n\nDNS Error: DNS type 'mx' lookup of acmee.com responded with code NXDOMAIN")] }));
        assert.deepEqual(failure, { recipients: ["hr@acmee.com"], badAddress: true, reason: "The part after the @ can't receive email." });
    });

    it("keeps the address when the email was blocked", () => {
        const failure = readDeliveryFailure(notice({ failed: "hr@acme.com", parts: [text("** Message blocked **\n\nYour message to hr@acme.com has been blocked. See technical details below for more information.\n\nThe response was:\n\n550 5.7.1 Message rejected. Unknown user policies apply."), reportParts({ "Final-Recipient": "rfc822; hr@acme.com", Action: "failed", Status: "5.7.1" }), returned] }));
        assert.equal(failure?.badAddress, false);
        assert.equal(failure?.reason, "Their server blocked it, often as spam.");
    });

    it("waits when Gmail is still trying", () => {
        assert.equal(readDeliveryFailure(notice({ subject: "Delivery Status Notification (Delay)", failed: "hr@acme.com", parts: [text("** Delivery incomplete **\n\nThere was a temporary problem delivering your message to hr@acme.com. Gmail will retry for 47 more hours. You'll be notified if the delivery fails permanently."), reportParts({ "Final-Recipient": "rfc822; hr@acme.com", Action: "delayed", Status: "4.4.1" })] })), null);
        assert.equal(readDeliveryFailure(notice({ failed: "hr@acme.com", parts: [text("There was a temporary problem delivering your message. Gmail will retry for 22 more hours.")] })), null);
    });

    it("reads it when Gmail gives up", () => {
        const failure = readDeliveryFailure(notice({ failed: "hr@acme.com", parts: [text("** Message not delivered **\n\nThere was a problem delivering your message to hr@acme.com.\n\nThe recipient server did not accept our requests to connect."), reportParts({ "Final-Recipient": "rfc822; hr@acme.com", Action: "failed", Status: "4.4.1" })] }));
        assert.deepEqual(failure, { recipients: ["hr@acme.com"], badAddress: false, reason: "Their mail server didn't answer." });
    });
});

describe("other mail servers", () => {
    it("Microsoft 365: not found, and refused at the edge", () => {
        const notFound = readDeliveryFailure(notice({
            from: "Microsoft Outlook <postmaster@acme.onmicrosoft.com>", subject: "Undeliverable: Application for Backend Engineer",
            parts: [text("<html><body><p>Your message to hr@acme.com couldn\u2019t be delivered.</p><p>hr wasn\u2019t found at acme.com.</p></body></html>", "text/html"), reportText("Final-Recipient: rfc822;hr@acme.com\nAction: failed\nStatus: 5.1.10\nDiagnostic-Code: smtp;550 5.1.10 RESOLVER.ADR.RecipientNotFound; Recipient hr@acme.com not found by\n SMTP address lookup")],
        }));
        assert.deepEqual(notFound, { recipients: ["hr@acme.com"], badAddress: true, reason: "The address doesn't exist." });
        const denied = readDeliveryFailure(notice({ failed: "hr@acme.com", parts: [text("Your message wasn't delivered."), reportParts({ "Final-Recipient": "rfc822; hr@acme.com", Action: "failed", Status: "5.4.1", "Diagnostic-Code": "smtp; 550 5.4.1 Recipient address rejected: Access denied. AS(201806281)" })] }));
        assert.equal(denied?.badAddress, true);
    });

    it("Exim: a full mailbox, in a plain email", () => {
        const failure = readDeliveryFailure(notice({
            from: "Mail Delivery System <Mailer-Daemon@mx.acme.com>", subject: "Mail delivery failed: returning message to sender", type: "text/plain",
            parts: [text("This message was created automatically by mail delivery software.\n\nA message that you sent could not be delivered to one or more of its\nrecipients. This is a permanent error. The following address(es) failed:\n\n  hr@acme.com\n    mailbox is full: retry timeout exceeded\n\n------ This is a copy of the message, including all the headers. ------\n\nFrom: jane@example.com\nI know the unknown user error well.")],
        }));
        assert.deepEqual(failure, { recipients: ["hr@acme.com"], badAddress: false, reason: "Their mailbox is full." });
    });

    it("qmail: no such mailbox, in a plain email", () => {
        const failure = readDeliveryFailure(notice({
            from: "MAILER-DAEMON@mx.acme.com", subject: "failure notice", type: "text/plain",
            parts: [text("Hi. This is the qmail-send program at mx.acme.com.\nI'm afraid I wasn't able to deliver your message to the following addresses.\nThis is a permanent error; I've given up. Sorry it didn't work out.\n\n<hr@acme.com>:\nSorry, no mailbox here by that name. (#5.1.1)\n\n--- Below this line is a copy of the message.\n\nTo: hr@acme.com")],
        }));
        assert.deepEqual(failure, { recipients: ["hr@acme.com"], badAddress: true, reason: "The address doesn't exist." });
    });

    it("Postfix: a warning is not a failure, a summary code is not the reason", () => {
        assert.equal(readDeliveryFailure(notice({
            from: "MAILER-DAEMON@mx.example.com (Mail Delivery System)", subject: "Delayed Mail (still being retried)",
            parts: [text("THIS IS A WARNING ONLY.  YOU DO NOT NEED TO RESEND YOUR MESSAGE.\n\nYour message could not be delivered for more than 4 hour(s).\nIt will be retried until it is 5 day(s) old."), reportText("Final-Recipient: rfc822; hr@acme.com\nAction: delayed\nStatus: 4.4.1")],
        })), null);
        const summed = readDeliveryFailure(notice({
            from: "MAILER-DAEMON@mx.example.com", subject: "Undelivered Mail Returned to Sender",
            parts: [text("I'm sorry to have to inform you that your message could not be delivered."), reportText("Final-Recipient: rfc822; hr@acme.com\nAction: failed\nStatus: 5.0.0\nDiagnostic-Code: smtp; 550 5.1.1 <hr@acme.com>: Recipient address rejected: User unknown in virtual mailbox table")],
        }));
        assert.equal(summed?.badAddress, true);
    });

    it("says what the code is when the words say nothing", () => {
        const failure = readDeliveryFailure(notice({ failed: "hr@acme.com", parts: [text("Something went wrong."), reportParts({ "Final-Recipient": "rfc822; hr@acme.com", Action: "failed", Status: "5.5.2" })] }));
        assert.deepEqual(failure, { recipients: ["hr@acme.com"], badAddress: false, reason: "Their mail server refused it (error 5.5.2)." });
    });

    it("doesn't blame the address for a refused sender", () => {
        const failure = readDeliveryFailure(notice({ failed: "hr@acme.com", parts: [text("Sender rejected."), reportParts({ "Final-Recipient": "rfc822; hr@acme.com", Action: "failed", Status: "5.1.8" })] }));
        assert.equal(failure?.badAddress, false);
    });
});

describe("mail that is not a failure", () => {
    it("is left alone", () => {
        const person = { from: "Priya <priya@acme.com>", type: "text/plain" };
        assert.equal(readDeliveryFailure(notice({ ...person, subject: "Re: Application", parts: [text("Thanks!")] })), null);
        assert.equal(readDeliveryFailure(notice({ ...person, subject: "Undeliverable parcels role", parts: [text("We are hiring for our returns team.")] })), null);
        assert.equal(readDeliveryFailure(notice({ subject: "Read: Application", type: "multipart/report; report-type=disposition-notification", parts: [text("Your message was read.")] })), null);
        assert.equal(readDeliveryFailure(notice({ subject: "Delivery Status Notification (Success)", parts: [text("Your message was successfully delivered."), reportText("Final-Recipient: rfc822; hr@acme.com\nAction: delivered\nStatus: 2.0.0")] })), null);
        assert.equal(readDeliveryFailure({ id: "x" }), null);
    });
});
