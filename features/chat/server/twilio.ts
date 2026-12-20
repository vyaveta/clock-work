import "server-only";
import { NonRetriableError } from "inngest";
import prisma from "@/lib/db";
import { getCredential } from "@/features/credentials/server/get-credential-value";
import {
    MESSAGING_SERVICE_SID_PATTERN, SMS_MAYBE_SENT, TWILIO_ACCOUNT_SID_PATTERN, parseSender, readSmsDelivered, readTwilioFailure, smsForm,
    type SmsDelivered, type SmsSender,
} from "../sms";
import type { Attempt } from "./send";

/** Twilio's two hosts. Nothing from a workflow or a credential ever becomes part of the host, so a call cannot be pointed elsewhere. */
const API = "https://api.twilio.com/2010-04-01";
const MESSAGING_API = "https://messaging.twilio.com/v1";
const ANSWER_WITHIN_MS = 20_000;

type Reply = { status: number; body: string; retryAfter: number | null };

/**
 * One call to Twilio. The Account SID and Auth Token go in a header (HTTP basic sign-in), never in the address.
 * It never follows a redirect and gives up after 20 seconds. No answer at all, for a call that sends something,
 * is an error that says the text may have gone out: a second try could send it twice.
 */
async function call(accountSid: string, token: string, url: string, form?: string): Promise<Reply> {
    // The ID becomes part of the address, so only what an ID looks like gets this far.
    if (!TWILIO_ACCOUNT_SID_PATTERN.test(accountSid)) throw new NonRetriableError("The Twilio Account SID is not valid.");
    let response: Response;
    try {
        response = await fetch(url, {
            method: form === undefined ? "GET" : "POST",
            headers: {
                Authorization: `Basic ${Buffer.from(`${accountSid}:${token}`).toString("base64")}`,
                Accept: "application/json",
                ...(form === undefined ? {} : { "Content-Type": "application/x-www-form-urlencoded" }),
            },
            body: form,
            redirect: "manual",
            signal: AbortSignal.timeout(ANSWER_WITHIN_MS),
            cache: "no-store",
        });
    } catch (error) {
        const timedOut = error instanceof Error && error.name === "TimeoutError";
        throw new NonRetriableError(`Twilio did not answer${timedOut ? ` within ${ANSWER_WITHIN_MS / 1000} seconds` : ""}. ${form === undefined ? "" : SMS_MAYBE_SENT}`.trim(), { cause: error });
    }
    // A short answer, whatever the server sends: only the start of it is ever read.
    const text = (await response.text().catch(() => "")).slice(0, 20_000);
    const wait = Number(response.headers.get("retry-after"));
    return { status: response.status, body: text, retryAfter: Number.isFinite(wait) && wait > 0 ? wait : null };
}

export type TwilioLogin = { accountSid: string; token: string; sender: SmsSender };

/**
 * One try at sending a text: done, or told to wait (it was certainly not sent). Anything else throws, and an
 * answer that leaves it unclear whether the text went out is never tried again.
 */
export async function attemptTwilio(login: TwilioLogin, message: { to: string; text: string }): Promise<Attempt<SmsDelivered>> {
    const reply = await call(login.accountSid, login.token, `${API}/Accounts/${login.accountSid}/Messages.json`, smsForm({ to: message.to, sender: login.sender, text: message.text }));
    if (reply.status >= 200 && reply.status < 300) {
        const delivered = readSmsDelivered(reply.body);
        if (delivered.sid) return { ok: true, delivered };
        throw new NonRetriableError(`Twilio answered, but not with a text it made, so it is unclear whether this one was sent. ${SMS_MAYBE_SENT}`);
    }

    const failure = readTwilioFailure(reply.status, reply.body, reply.retryAfter);
    if (failure.retryAfter !== undefined) return { ok: false, retryAfter: failure.retryAfter, message: failure.message };
    throw new NonRetriableError(failure.message);
}

/**
 * The saved Account SID, Auth Token and sender for a step, checked again here: what is stored could have been
 * saved by an older version, and the SID becomes part of an address. Call it inside the step that sends, and
 * never return the token from a step: what a step returns is kept by Inngest.
 */
export async function loadTwilio(workflowId: string, credentialId: string): Promise<TwilioLogin> {
    const owner = await prisma.workFlow.findUnique({ where: { id: workflowId }, select: { userId: true } });
    if (!owner) throw new NonRetriableError("Workflow was not found.");

    let saved: Awaited<ReturnType<typeof getCredential>>;
    try {
        saved = await getCredential(credentialId, owner.userId, "TWILIO");
    } catch (error) {
        throw new NonRetriableError("The saved Twilio Auth Token could not be read. Save it again under Credentials.", { cause: error });
    }
    if (!saved) throw new NonRetriableError("The Twilio account chosen in this step was deleted. Choose another in the step's settings and save the workflow.");
    const accountSid = saved.details.accountSid ?? "";
    if (!TWILIO_ACCOUNT_SID_PATTERN.test(accountSid)) throw new NonRetriableError("The saved Twilio credential has no valid Account SID. Add it under Credentials.");
    const sender = parseSender(saved.details.sender ?? "");
    if (!sender.ok) throw new NonRetriableError("The saved Twilio credential has no valid \"Send from\" sender. Fix it under Credentials.");
    return { accountSid, token: saved.value, sender: sender.sender };
}

export type TwilioCheck =
    | { ok: true; name: string | null; type: string | null }
    /** `definitive`: Twilio itself said no. Otherwise Twilio could not be reached, which proves nothing. */
    | { ok: false; field: "accountSid" | "value" | "sender"; message: string; definitive: boolean };

/** What the saved sender's number says about itself, from the account's list of numbers: null when that cannot be read. */
function readNumbers(body: string): { sms: boolean | null }[] | null {
    try {
        const list = (JSON.parse(body) as { incoming_phone_numbers?: unknown } | null)?.incoming_phone_numbers;
        if (!Array.isArray(list)) return null;
        return list.map((item) => {
            const sms = (item as { capabilities?: { sms?: unknown } } | null)?.capabilities?.sms;
            return { sms: typeof sms === "boolean" ? sms : null };
        });
    } catch {
        return null;
    }
}

/**
 * Whether the account really owns the sender. Only an answer that says it does not counts: a number or service
 * that cannot be looked up is left alone, since Twilio may simply be slow, or the sender is a name.
 */
async function senderProblem(accountSid: string, token: string, sender: SmsSender): Promise<TwilioCheck | null> {
    const wrong = (message: string): TwilioCheck => ({ ok: false, field: "sender", definitive: true, message });
    try {
        if (sender.kind === "number") {
            const reply = await call(accountSid, token, `${API}/Accounts/${accountSid}/IncomingPhoneNumbers.json?PageSize=1&PhoneNumber=${encodeURIComponent(sender.value)}`);
            const numbers = reply.status === 200 ? readNumbers(reply.body) : null;
            if (!numbers) return null;
            if (numbers.length === 0) {
                return wrong("That number is not one of this Twilio account's phone numbers. Copy it from Phone Numbers > Manage > Active numbers in the Twilio Console, or use a Messaging Service ID.");
            }
            if (numbers[0].sms === false) return wrong("That number cannot send text messages: it only makes calls. Choose a number that can send SMS.");
        } else if (sender.kind === "service" && MESSAGING_SERVICE_SID_PATTERN.test(sender.value)) {
            const reply = await call(accountSid, token, `${MESSAGING_API}/Services/${sender.value}`);
            if (reply.status === 404) return wrong("This Twilio account has no Messaging Service with that ID. Copy it from Messaging > Services in the Twilio Console.");
        }
    } catch {
        // Not reachable right now: that proves nothing.
    }
    return null;
}

/**
 * Asks Twilio about the account: proves the Account SID and Auth Token go together, says whose they are, and
 * that the sender is one of the account's own. Trouble reaching Twilio does not stop a save.
 */
export async function checkTwilio(accountSid: string, token: string, sender: SmsSender): Promise<TwilioCheck> {
    if (!TWILIO_ACCOUNT_SID_PATTERN.test(accountSid)) {
        return { ok: false, field: "accountSid", definitive: true, message: "An Account SID is AC followed by 32 letters and numbers. Copy it from the top of the Twilio Console." };
    }
    let reply: Reply;
    try {
        reply = await call(accountSid, token, `${API}/Accounts/${accountSid}.json`);
    } catch {
        return { ok: false, field: "value", definitive: false, message: "Clock Work could not reach Twilio to check the Account SID and Auth Token." };
    }

    if (reply.status === 200) {
        let name: string | null = null;
        let type: string | null = null;
        let state: string | null = null;
        try {
            const account = JSON.parse(reply.body) as { friendly_name?: unknown; status?: unknown; type?: unknown } | null;
            name = typeof account?.friendly_name === "string" ? account.friendly_name : null;
            type = typeof account?.type === "string" ? account.type : null;
            state = typeof account?.status === "string" ? account.status : null;
        } catch {
            // Twilio took the sign-in: what else it said does not matter.
        }
        if (state === "suspended" || state === "closed") {
            return { ok: false, field: "accountSid", definitive: true, message: `This Twilio account is ${state}, so it cannot send texts. Check the Twilio Console.` };
        }
        return (await senderProblem(accountSid, token, sender)) ?? { ok: true, name, type };
    }

    // Only Twilio's own "this is wrong" counts. A wait, a gateway error or anything unclear does not stop a save.
    const failure = readTwilioFailure(reply.status, reply.body, reply.retryAfter);
    if (failure.credentials) {
        return { ok: false, field: "value", definitive: true, message: "Twilio does not accept this Account SID and Auth Token pair. Copy both again from the Twilio Console: an Auth Token that was changed there stops working." };
    }
    if (reply.status === 404) {
        return { ok: false, field: "accountSid", definitive: true, message: "Twilio has no account with this Account SID. Copy it from the top of the Twilio Console." };
    }
    return { ok: false, field: "value", definitive: false, message: failure.message };
}
