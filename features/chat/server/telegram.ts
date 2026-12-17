import "server-only";
import { NonRetriableError } from "inngest";
import prisma from "@/lib/db";
import { getCredentialValue } from "@/features/credentials/server/get-credential-value";
import {
    MAYBE_SENT, TELEGRAM_METHODS, TELEGRAM_TOKEN_PATTERN, readTelegramDelivered, readTelegramFailure, telegramBody,
    type TelegramDelivered, type TelegramKind, type TelegramMessage,
} from "../telegram";
import type { Attempt } from "./send";

const API = "https://api.telegram.org";
const ANSWER_WITHIN_MS = 20_000;

type Reply = { status: number; body: string; retryAfter: number | null };

/**
 * One call to the Bot API. The address holds the bot token, so it is never put in a message or a log.
 * It never follows a redirect and gives up after 20 seconds. No answer at all is an error that says the
 * message may have gone out: a second try could send it twice.
 */
async function call(token: string, method: string, body: unknown = {}): Promise<Reply> {
    let response: Response;
    try {
        response = await fetch(`${API}/bot${token}/${method}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
            redirect: "manual",
            signal: AbortSignal.timeout(ANSWER_WITHIN_MS),
            cache: "no-store",
        });
    } catch (error) {
        const timedOut = error instanceof Error && error.name === "TimeoutError";
        throw new NonRetriableError(`Telegram did not answer${timedOut ? ` within ${ANSWER_WITHIN_MS / 1000} seconds` : ""}. ${MAYBE_SENT}`, { cause: error });
    }
    // A short answer, whatever the server sends: only the start of it is ever read.
    const text = (await response.text().catch(() => "")).slice(0, 20_000);
    const wait = Number(response.headers.get("retry-after"));
    return { status: response.status, body: text, retryAfter: Number.isFinite(wait) && wait > 0 ? wait : null };
}

const succeeded = (reply: Reply) => reply.status === 200 && /"ok"\s*:\s*true/.test(reply.body);

/**
 * One try at sending a message: done, or told to wait (it was certainly not sent). Anything else throws.
 * When Telegram cannot read the formatting, nothing was sent, so the text goes out once more as it was
 * written, rather than failing a run over a stray asterisk.
 */
export async function attemptTelegram(token: string, message: TelegramMessage, plainFallback?: string): Promise<Attempt<TelegramDelivered>> {
    const send = (current: TelegramMessage) => call(token, TELEGRAM_METHODS[current.kind], telegramBody(current));
    let reply = await send(message);
    if (succeeded(reply)) return { ok: true, delivered: readTelegramDelivered(reply.body) };

    let failure = readTelegramFailure(reply.status, reply.body, reply.retryAfter, message.kind);
    if (failure.formatting && plainFallback !== undefined) {
        reply = await send({ ...message, text: plainFallback, parseMode: undefined });
        if (succeeded(reply)) return { ok: true, delivered: readTelegramDelivered(reply.body) };
        failure = readTelegramFailure(reply.status, reply.body, reply.retryAfter, message.kind);
    }
    if (failure.retryAfter !== undefined) return { ok: false, retryAfter: failure.retryAfter, message: failure.message };
    throw new NonRetriableError(failure.message);
}

/**
 * The saved bot token for a step, checked again here: what is stored could have been saved by an older version,
 * and the token becomes part of an address. Call it inside the step that sends, and never return the token from
 * a step: what a step returns is kept by Inngest.
 */
export async function loadTelegramToken(workflowId: string, credentialId: string) {
    const owner = await prisma.workFlow.findUnique({ where: { id: workflowId }, select: { userId: true } });
    if (!owner) throw new NonRetriableError("Workflow was not found.");

    let saved: string | null;
    try {
        saved = await getCredentialValue(credentialId, owner.userId, "TELEGRAM_BOT");
    } catch (error) {
        throw new NonRetriableError("The saved Telegram bot token could not be read. Save it again under Credentials.", { cause: error });
    }
    if (!saved) throw new NonRetriableError("The Telegram bot chosen in this step was deleted. Choose another in the step's settings and save the workflow.");
    if (!TELEGRAM_TOKEN_PATTERN.test(saved)) throw new NonRetriableError("The saved Telegram bot token is not a valid token. Replace it under Credentials.");
    return saved;
}

export type TokenCheck =
    | { ok: true; username: string | null; name: string | null }
    /** `definitive`: Telegram itself said the token is wrong. Otherwise Telegram could not be reached, which proves nothing. */
    | { ok: false; message: string; definitive: boolean };

/** Asks Telegram who the bot is (getMe): proves a token works, and says which bot it is. */
export async function checkTelegramToken(token: string): Promise<TokenCheck> {
    let reply: Reply;
    try {
        reply = await call(token, "getMe");
    } catch {
        return { ok: false, definitive: false, message: "Clock Work could not reach Telegram to check the token." };
    }
    if (succeeded(reply)) {
        try {
            const bot = (JSON.parse(reply.body) as { result?: { username?: unknown; first_name?: unknown } }).result;
            return {
                ok: true,
                username: typeof bot?.username === "string" ? bot.username : null,
                name: typeof bot?.first_name === "string" ? bot.first_name : null,
            };
        } catch {
            return { ok: true, username: null, name: null };
        }
    }
    const failure = readTelegramFailure(reply.status, reply.body, reply.retryAfter);
    return { ok: false, definitive: failure.token === true, message: failure.message };
}

export type FoundChat = { id: string; type: string; name: string };

/**
 * The chats that wrote to the bot, or added it, lately: what getUpdates still holds (Telegram keeps updates a
 * day). It is how someone finds the number of a chat to send to. It only reads: nothing is marked as read.
 */
export async function findTelegramChats(token: string): Promise<{ ok: true; chats: FoundChat[] } | { ok: false; message: string }> {
    let reply: Reply;
    try {
        reply = await call(token, "getUpdates", { limit: 100, timeout: 0 });
    } catch {
        return { ok: false, message: "Clock Work could not reach Telegram." };
    }
    if (!succeeded(reply)) {
        if (reply.status === 409) {
            return {
                ok: false,
                message: /webhook/i.test(reply.body)
                    ? "This bot has a webhook set, so Telegram will not list its chats. Remove the webhook, or type the chat number yourself."
                    : "Another program is reading this bot's messages right now, so Telegram will not list its chats. Try again in a minute, or type the chat number yourself.",
            };
        }
        return { ok: false, message: readTelegramFailure(reply.status, reply.body, reply.retryAfter).message };
    }

    const chats = new Map<string, FoundChat>();
    try {
        const updates = (JSON.parse(reply.body) as { result?: Record<string, unknown>[] }).result ?? [];
        for (const update of updates) {
            for (const value of Object.values(update)) {
                const chat = value && typeof value === "object" ? (value as { chat?: Record<string, unknown> }).chat : undefined;
                if (!chat || typeof chat.id !== "number" || typeof chat.type !== "string") continue;
                // A group or channel is known by its title; a person by their name and, when they have one, @username.
                const text = (part: unknown) => (typeof part === "string" ? part.trim() : "");
                const person = [text(chat.first_name), text(chat.last_name)].filter(Boolean).join(" ");
                const handle = text(chat.username) ? `@${text(chat.username)}` : "";
                const name = text(chat.title) || (person && handle ? `${person} (${handle})` : person || handle) || String(chat.id);
                chats.set(String(chat.id), { id: String(chat.id), type: chat.type, name });
            }
        }
    } catch {
        return { ok: false, message: "Telegram's answer could not be read." };
    }
    return { ok: true, chats: [...chats.values()] };
}

export type { TelegramKind };
