import "server-only";
import { NonRetriableError } from "inngest";
import prisma from "@/lib/db";
import { getCredentialValue } from "@/features/credentials/server/get-credential-value";
import { MAYBE_POSTED } from "../failure";
import { discordPayload, readDiscordDelivered, readDiscordFailure } from "../discord";
import { readSlackFailure } from "../slack";
import { WEBHOOK_SERVICES, parseWebhookUrl, type WebhookCredentialType } from "../webhooks";

/** What a posted message leaves behind. Slack's webhooks answer with nothing, so there the ids stay empty. */
export type Delivered = { messageId: string | null; channelId: string | null };

/**
 * One try at posting: done, or told to wait (the message was certainly not posted). Anything else throws.
 * `T` is what a posted message leaves behind; Telegram and WhatsApp keep more than Discord's two ids.
 */
export type Attempt<T = Delivered> = { ok: true; delivered: T } | { ok: false; retryAfter: number; message: string };

const ANSWER_WITHIN_MS = 20_000;

type Reply = { status: number; body: string; retryAfter: number | null };

/**
 * One POST of a JSON message to a webhook. It never follows a redirect (a webhook that sends you elsewhere is
 * not one of ours) and gives up after 20 seconds. No answer at all is an error that says the message may have
 * gone out: a second try could post it twice.
 */
async function postWebhook(service: "Discord" | "Slack", url: string, payload: unknown): Promise<Reply> {
    let response: Response;
    try {
        response = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
            redirect: "manual",
            signal: AbortSignal.timeout(ANSWER_WITHIN_MS),
            cache: "no-store",
        });
    } catch (error) {
        const timedOut = error instanceof Error && error.name === "TimeoutError";
        throw new NonRetriableError(`${service} did not answer${timedOut ? ` within ${ANSWER_WITHIN_MS / 1000} seconds` : ""}. ${MAYBE_POSTED}`, { cause: error });
    }
    // A short answer, whatever the server sends: only the start of it is ever read.
    const body = (await response.text().catch(() => "")).slice(0, 4000);
    const wait = Number(response.headers.get("retry-after"));
    return { status: response.status, body, retryAfter: Number.isFinite(wait) && wait > 0 ? wait : null };
}

/** Posts to a Discord webhook. `url` is the plain address; this asks Discord to answer with the message it made. */
export async function attemptDiscord(url: string, message: { content: string; name?: string; avatar?: string; mentions: boolean }): Promise<Attempt> {
    const reply = await postWebhook("Discord", `${url}?wait=true`, discordPayload(message));
    if (reply.status === 200 || reply.status === 204) return { ok: true, delivered: readDiscordDelivered(reply.body) };
    const failure = readDiscordFailure(reply.status, reply.body, reply.retryAfter);
    if (failure.retryAfter !== undefined) return { ok: false, retryAfter: failure.retryAfter, message: failure.message };
    throw new NonRetriableError(failure.message);
}

/** Posts to a Slack webhook. */
export async function attemptSlack(url: string, text: string): Promise<Attempt> {
    const reply = await postWebhook("Slack", url, { text });
    if (reply.status === 200) return { ok: true, delivered: { messageId: null, channelId: null } };
    const failure = readSlackFailure(reply.status, reply.body, reply.retryAfter);
    if (failure.retryAfter !== undefined) return { ok: false, retryAfter: failure.retryAfter, message: failure.message };
    throw new NonRetriableError(failure.message);
}

/**
 * The saved webhook address for a step, checked again here: what is stored could have been saved by an older
 * version, and a bad address must never be requested. Call it inside the step that posts, and never return
 * the address from a step: what a step returns is kept by Inngest.
 */
export async function loadWebhook(type: WebhookCredentialType, workflowId: string, credentialId: string) {
    const service = WEBHOOK_SERVICES[type].name;
    const owner = await prisma.workFlow.findUnique({ where: { id: workflowId }, select: { userId: true } });
    if (!owner) throw new NonRetriableError("Workflow was not found.");

    let saved: string | null;
    try {
        saved = await getCredentialValue(credentialId, owner.userId, type);
    } catch (error) {
        throw new NonRetriableError(`The saved ${service} webhook could not be read. Save it again under Credentials.`, { cause: error });
    }
    if (!saved) throw new NonRetriableError(`The ${service} webhook chosen in this step was deleted. Choose another in the step's settings and save the workflow.`);

    const parsed = parseWebhookUrl(type, saved);
    if (!parsed.ok) throw new NonRetriableError(`The saved ${service} webhook is not a valid address. Replace it under Credentials.`);
    return parsed.url;
}
