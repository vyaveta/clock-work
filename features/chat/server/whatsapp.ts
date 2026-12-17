import "server-only";
import { NonRetriableError } from "inngest";
import prisma from "@/lib/db";
import { getCredential } from "@/features/credentials/server/get-credential-value";
import { GRAPH_VERSION } from "@/features/meta/server/graph";
import {
    MAYBE_SENT, PHONE_NUMBER_ID_PATTERN, readWhatsAppDelivered, readWhatsAppFailure, whatsappBody,
    type WhatsAppDelivered, type WhatsAppMessage,
} from "../whatsapp";
import type { Attempt } from "./send";

const API = `https://graph.facebook.com/${GRAPH_VERSION}`;
const ANSWER_WITHIN_MS = 20_000;

type Reply = { status: number; body: string; retryAfter: number | null };

/**
 * One call to the WhatsApp Cloud API. The access token goes in a header, never in the address. It never
 * follows a redirect and gives up after 20 seconds. No answer at all is an error that says the message may
 * have gone out: a second try could send it twice.
 */
async function call(token: string, path: string, body?: unknown): Promise<Reply> {
    let response: Response;
    try {
        response = await fetch(`${API}/${path}`, {
            method: body === undefined ? "GET" : "POST",
            headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
            body: body === undefined ? undefined : JSON.stringify(body),
            redirect: "manual",
            signal: AbortSignal.timeout(ANSWER_WITHIN_MS),
            cache: "no-store",
        });
    } catch (error) {
        const timedOut = error instanceof Error && error.name === "TimeoutError";
        throw new NonRetriableError(`WhatsApp did not answer${timedOut ? ` within ${ANSWER_WITHIN_MS / 1000} seconds` : ""}. ${body === undefined ? "" : MAYBE_SENT}`.trim(), { cause: error });
    }
    // A short answer, whatever the server sends: only the start of it is ever read.
    const text = (await response.text().catch(() => "")).slice(0, 20_000);
    const wait = Number(response.headers.get("retry-after"));
    return { status: response.status, body: text, retryAfter: Number.isFinite(wait) && wait > 0 ? wait : null };
}

/**
 * One try at sending a message: done, or told to wait (it was certainly not sent). Anything else throws.
 * `phoneNumberId` is the sender's WhatsApp Business phone number (an ID, not the number itself).
 */
export async function attemptWhatsApp(token: string, phoneNumberId: string, message: WhatsAppMessage): Promise<Attempt<WhatsAppDelivered>> {
    const reply = await call(token, `${phoneNumberId}/messages`, whatsappBody(message));
    if (reply.status === 200 && /"messages"\s*:\s*\[/.test(reply.body)) return { ok: true, delivered: readWhatsAppDelivered(reply.body) };

    const failure = readWhatsAppFailure(reply.status, reply.body, reply.retryAfter);
    if (failure.retryAfter !== undefined) return { ok: false, retryAfter: failure.retryAfter, message: failure.message };
    throw new NonRetriableError(failure.message);
}

/**
 * The saved access token and phone number ID for a step, checked again here: what is stored could have been
 * saved by an older version, and the ID becomes part of an address. Call it inside the step that sends, and
 * never return the token from a step: what a step returns is kept by Inngest.
 */
export async function loadWhatsApp(workflowId: string, credentialId: string) {
    const owner = await prisma.workFlow.findUnique({ where: { id: workflowId }, select: { userId: true } });
    if (!owner) throw new NonRetriableError("Workflow was not found.");

    let saved: Awaited<ReturnType<typeof getCredential>>;
    try {
        saved = await getCredential(credentialId, owner.userId, "WHATSAPP");
    } catch (error) {
        throw new NonRetriableError("The saved WhatsApp access token could not be read. Save it again under Credentials.", { cause: error });
    }
    if (!saved) throw new NonRetriableError("The WhatsApp account chosen in this step was deleted. Choose another in the step's settings and save the workflow.");
    const phoneNumberId = saved.details.phoneNumberId ?? "";
    if (!PHONE_NUMBER_ID_PATTERN.test(phoneNumberId)) throw new NonRetriableError("The saved WhatsApp credential has no valid phone number ID. Add it under Credentials.");
    return { token: saved.value, phoneNumberId };
}

export type WhatsAppCheck =
    | { ok: true; phone: string | null; name: string | null }
    /** `definitive`: Meta itself said no. Otherwise Meta could not be reached, which proves nothing. */
    | { ok: false; field: "value" | "phoneNumberId"; message: string; definitive: boolean };

/** Asks Meta about the phone number: proves the token and the phone number ID go together, and says which number it is. */
export async function checkWhatsAppToken(token: string, phoneNumberId: string): Promise<WhatsAppCheck> {
    if (!PHONE_NUMBER_ID_PATTERN.test(phoneNumberId)) {
        return { ok: false, field: "phoneNumberId", definitive: true, message: "A phone number ID is a long number, like 106540352242922. It is not the phone number itself." };
    }
    let reply: Reply;
    try {
        reply = await call(token, `${phoneNumberId}?fields=display_phone_number,verified_name`);
    } catch {
        return { ok: false, field: "value", definitive: false, message: "Clock Work could not reach Meta to check the token." };
    }
    if (reply.status === 200) {
        try {
            const number = JSON.parse(reply.body) as { display_phone_number?: unknown; verified_name?: unknown };
            return {
                ok: true,
                phone: typeof number.display_phone_number === "string" ? number.display_phone_number : null,
                name: typeof number.verified_name === "string" ? number.verified_name : null,
            };
        } catch {
            return { ok: true, phone: null, name: null };
        }
    }
    const failure = readWhatsAppFailure(reply.status, reply.body, reply.retryAfter);
    // Only Meta's own "this is wrong" counts. A wait, a gateway error or anything unclear does not stop a save.
    if (failure.token) return { ok: false, field: "value", definitive: true, message: failure.message };
    if (failure.phoneNumber || /"code"\s*:\s*100\b/.test(reply.body)) {
        return { ok: false, field: "phoneNumberId", definitive: true, message: "Meta cannot find this phone number ID, or this token has no access to it. Copy the Phone number ID from WhatsApp > API Setup." };
    }
    if (reply.status === 403 || /"code"\s*:\s*(10|200|299)\b/.test(reply.body)) {
        return { ok: false, field: "value", definitive: true, message: failure.message };
    }
    return { ok: false, field: "value", definitive: false, message: failure.message };
}
