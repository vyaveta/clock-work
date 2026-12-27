import { TRPCError } from "@trpc/server";
import z from "zod";
import { PAGINATION } from "@/config/constants";
import prisma from "@/lib/db";
import { decrypt, encrypt } from "@/lib/encryption";
import { CredentialType } from "@/lib/generated/prisma/enums";
import { checkTelegramToken, findTelegramChats } from "@/features/chat/server/telegram";
import { sendTestMessage } from "@/features/chat/server/test-message";
import { checkTwilio } from "@/features/chat/server/twilio";
import { checkWhatsAppToken } from "@/features/chat/server/whatsapp";
import { TWILIO_ACCOUNT_SID_PATTERN, parseSender } from "@/features/chat/sms";
import { TELEGRAM_TOKEN_PATTERN } from "@/features/chat/telegram";
import { isWebhookType, maskWebhook, parseWebhookUrl } from "@/features/chat/webhooks";
import { PHONE_NUMBER_ID_PATTERN } from "@/features/chat/whatsapp";
import { maskPostgresUrl, parsePostgresUrl } from "@/features/databases/postgres";
import { maskRedisUrl, parseRedisUrl } from "@/features/databases/redis";
import { checkPostgres } from "@/features/databases/server/postgres";
import { checkRedis } from "@/features/databases/server/redis";
import { checkSupabase } from "@/features/databases/server/supabase";
import { KEY_CHARACTERS, parseProjectUrl, supabaseKeyRole } from "@/features/databases/supabase";
import { checkToken } from "@/features/executions/components/apify/api";
import { checkNotionToken } from "@/features/executions/components/notion/client";
import { maskGithubToken } from "@/features/github/config";
import { checkGithubToken } from "@/features/github/server/api";
import { checkMetaApp } from "@/features/meta/server/graph";
import { checkYoutubeKey } from "@/features/youtube/server/api";
import { createTRPCRouter, fieldError, pageProcedure, protectedProcedure } from "@/trpc/init";
import { checkCredential } from "./check-credential";
import { checkKey } from "./check-key";
import {
    CLOUDFLARE_ACCOUNT_ID_PATTERN, CREDENTIAL_CATEGORIES, CREDENTIAL_TYPES, LINKEDIN_CLIENT_ID_PATTERN, META_APP_ID_PATTERN, META_CONFIG_ID_PATTERN, hintFor,
    isAppCredential, maskKey, matchesType, readDetails, type CredentialDetails,
} from "../credential-types";

// The stored secret is write-only: it is never included in a response. `details` holds
// only what is safe to show, like a masked key or a Meta app's public App ID.
const publicFields = {
    id: true,
    name: true,
    type: true,
    details: true,
    createdAt: true,
    updatedAt: true,
} as const;

const API_KEY_TYPES = ["OPENAI", "GEMINI", "ANTHROPIC", "GROQ", "OPENROUTER", "NVIDIA", "ELEVENLABS", "GOOGLE_TTS"] as const;
const WEBHOOK_TYPES = ["DISCORD_WEBHOOK", "SLACK_WEBHOOK"] as const;

const nameSchema = z.string().trim().min(1, "Give it a name").max(80, "Use 80 characters or fewer");
const secretSchema = (missing: string) => z.string().trim().min(1, missing).regex(/^\S+$/, "Remove the spaces: paste just the key");
const appIdSchema = z.string().trim().regex(META_APP_ID_PATTERN, "An App ID is a long number, like 1234567890123456");
const configIdSchema = z.string().trim().regex(META_CONFIG_ID_PATTERN, "A configuration ID is a long number").or(z.literal(""));
const accountIdSchema = z.string().trim().regex(CLOUDFLARE_ACCOUNT_ID_PATTERN, "An account ID is 32 letters and numbers");
const clientIdSchema = z.string().trim().regex(LINKEDIN_CLIENT_ID_PATTERN, "A Client ID is a short code of letters and numbers, from your app's Auth tab");
const botTokenSchema = z.string().trim().min(1, "Paste the bot token").regex(/^\S+$/, "Remove the spaces: paste just the token")
    .regex(TELEGRAM_TOKEN_PATTERN, "That does not look like a bot token. It is a number, a colon and about 35 letters and numbers: 123456789:AAH…");
const phoneNumberIdSchema = z.string().trim().regex(PHONE_NUMBER_ID_PATTERN, "A phone number ID is a long number, like 106540352242922. It is not the phone number itself.");
const accountSidSchema = z.string().trim().regex(TWILIO_ACCOUNT_SID_PATTERN, "An Account SID is AC followed by 32 letters and numbers. Copy it from the top of the Twilio Console.");

const createInput = z.discriminatedUnion("type", [
    z.object({ type: z.enum(API_KEY_TYPES), name: nameSchema, value: secretSchema("Paste the API key") }),
    z.object({ type: z.literal(CredentialType.CLOUDFLARE), name: nameSchema, accountId: accountIdSchema, value: secretSchema("Paste the API token") }),
    z.object({
        type: z.literal(CredentialType.META_APP),
        name: nameSchema,
        appId: appIdSchema,
        appSecret: secretSchema("Paste the App Secret"),
        configId: configIdSchema.optional(),
    }),
    z.object({ type: z.literal(CredentialType.LINKEDIN_APP), name: nameSchema, appId: clientIdSchema, appSecret: secretSchema("Paste the Client Secret") }),
    // Checked as a Discord or Slack address below, where the message can say which one is wrong.
    z.object({ type: z.enum(WEBHOOK_TYPES), name: nameSchema, value: z.string().trim().min(1, "Paste the webhook URL") }),
    // Kept apart from the AI keys above: its token is checked with Apify when it is saved (see create).
    z.object({ type: z.literal(CredentialType.APIFY), name: nameSchema, value: secretSchema("Paste the API token") }),
    // Checked with GitHub when saved (see create). GitHub charges nothing for a token.
    z.object({ type: z.literal(CredentialType.GITHUB), name: nameSchema, value: secretSchema("Paste the token") }),
    // Checked with Notion when saved (see create): the check only asks whose token it is.
    z.object({ type: z.literal(CredentialType.NOTION), name: nameSchema, value: secretSchema("Paste the token") }),
    // Checked with YouTube when saved (see create): the check uses 1 unit of the free daily quota.
    z.object({ type: z.literal(CredentialType.YOUTUBE), name: nameSchema, value: secretSchema("Paste the API key") }),
    // Checked with Telegram and Meta when saved (see create). Telegram charges nothing for a bot; WhatsApp is billed by Meta to the person's own account.
    z.object({ type: z.literal(CredentialType.TELEGRAM_BOT), name: nameSchema, value: botTokenSchema }),
    z.object({ type: z.literal(CredentialType.WHATSAPP), name: nameSchema, phoneNumberId: phoneNumberIdSchema, value: secretSchema("Paste the access token") }),
    // Checked with the project and with the Redis server when saved (see create). Both have free plans.
    z.object({ type: z.literal(CredentialType.SUPABASE), name: nameSchema, projectUrl: z.string().trim().min(1, "Paste the project URL"), value: secretSchema("Paste the API key") }),
    z.object({ type: z.literal(CredentialType.REDIS), name: nameSchema, value: z.string().trim().min(1, "Paste the connection URL") }),
    // Connected to when saved (see create): the text of someone's files is kept there. Neon and Supabase have free plans.
    z.object({ type: z.literal(CredentialType.VECTOR_DB), name: nameSchema, value: z.string().trim().min(1, "Paste the connection URL") }),
    // Checked with Twilio when saved (see create). Twilio bills the person's own account for each text.
    z.object({
        type: z.literal(CredentialType.TWILIO),
        name: nameSchema,
        accountSid: accountSidSchema,
        // Read as a number, a Messaging Service ID or a sender name by parseSender, which can say which is wrong.
        sender: z.string().trim().min(1, "Enter the number, Messaging Service ID or sender name the texts come from"),
        value: secretSchema("Paste the Auth Token"),
    }),
]);

/**
 * The text to keep for a pasted secret. A webhook URL must be an address on its own service, and comes back
 * tidied (no query, one host). A key only has to be free of spaces.
 */
function checkedSecret(type: CredentialType, pasted: string) {
    if (isWebhookType(type)) {
        const parsed = parseWebhookUrl(type, pasted);
        if (!parsed.ok) throw fieldError("value", parsed.message);
        return parsed.url;
    }
    if (/\s/.test(pasted)) throw fieldError("value", "Remove the spaces: paste just the key");
    return pasted;
}

/** JSON without empty keys. */
const compact = (details: CredentialDetails) =>
    Object.fromEntries(Object.entries(details).filter(([, value]) => value)) as CredentialDetails;

/**
 * Checks an Apify token with Apify, so a mistyped one is caught when it is saved and not on the first run.
 * Trouble reaching Apify does not stop it being saved: only an answer that says the token is wrong does.
 */
async function verifyApifyToken(token: string) {
    const check = await checkToken(token);
    if (check.ok === false) throw fieldError("value", check.message);
}

/**
 * Checks a GitHub token with GitHub, so a mistyped one is caught when it is saved. Trouble reaching GitHub does
 * not stop it being saved: only an answer that says the token is wrong does. Returns what to keep beside it.
 */
async function verifyGithubToken(token: string): Promise<CredentialDetails> {
    const check = await checkGithubToken(token);
    if (!check.ok && check.definitive) throw fieldError("value", check.message);
    return check.ok ? { username: check.login || undefined } : {};
}

/** The same for an AI or voice key. NVIDIA and Cloudflare have no free way to ask, so theirs are saved as pasted. */
async function verifyApiKey(type: CredentialType, key: string) {
    const check = await checkKey(type, key);
    if (check && !check.ok && check.definitive) throw fieldError("value", check.message);
}

/** The same for a YouTube key, so a Gemini key or a project without the API turned on is caught when it is saved. */
async function verifyYoutubeKey(key: string) {
    const check = await checkYoutubeKey(key);
    if (!check.ok && check.definitive) throw fieldError("value", check.message);
}

/** The same for a Notion integration token. What is kept beside it is the workspace's name, so two can be told apart. */
async function verifyNotionToken(token: string): Promise<CredentialDetails> {
    const check = await checkNotionToken(token);
    if (!check.ok && check.definitive) throw fieldError("value", check.message);
    return check.ok ? { accountName: check.workspace || undefined } : {};
}

/**
 * Checks a Telegram bot token with Telegram (getMe), so a mistyped one is caught when it is saved. Trouble reaching
 * Telegram does not stop it being saved: only an answer that says the token is wrong does. Returns what to keep beside it.
 */
async function verifyTelegramToken(token: string): Promise<CredentialDetails> {
    const check = await checkTelegramToken(token);
    if (!check.ok && check.definitive) throw fieldError("value", check.message);
    return check.ok ? { username: check.username ?? undefined } : {};
}

/** The same for a WhatsApp token and the phone number ID it sends from: Meta says whether they go together. */
async function verifyWhatsApp(token: string, phoneNumberId: string): Promise<CredentialDetails> {
    const check = await checkWhatsAppToken(token, phoneNumberId);
    if (!check.ok && check.definitive) throw fieldError(check.field, check.message);
    return check.ok ? { phone: check.phone ?? undefined, verifiedName: check.name ?? undefined } : {};
}

/**
 * Checks a Supabase project URL and key with the project. Only an answer that says the key or the address is wrong
 * stops it being saved: a paused project, say, can still be saved. Returns what to keep beside the key.
 */
async function verifySupabase(projectUrl: string, key: string): Promise<CredentialDetails> {
    const parsed = parseProjectUrl(projectUrl);
    if (!parsed.ok) throw fieldError("projectUrl", parsed.message);
    if (!KEY_CHARACTERS.test(key)) throw fieldError("value", "The key has a character that can't be in a key. Copy it again from your project's API settings.");
    const check = await checkSupabase(parsed.url, key);
    if (!check.ok && check.definitive) throw fieldError(check.field, check.message);
    const role = supabaseKeyRole(key);
    return { projectUrl: parsed.url, keyRole: role === "unknown" ? undefined : role };
}

/** Connects to a Redis connection URL, so a wrong host, port or password is caught when it is saved and not on the first run. */
async function verifyRedis(url: string): Promise<CredentialDetails> {
    const parsed = parseRedisUrl(url);
    if (!parsed.ok) throw fieldError("value", parsed.message);
    const check = await checkRedis(url);
    if (!check.ok) throw fieldError("value", check.message);
    return { hint: maskRedisUrl(parsed.target) };
}

/** The same for a Postgres database. What is saved is only the URL, also when it was pasted inside a command. */
async function verifyPostgres(pasted: string) {
    const parsed = parsePostgresUrl(pasted);
    if (!parsed.ok) throw fieldError("value", parsed.message);
    const check = await checkPostgres(parsed.url);
    if (!check.ok) throw fieldError("value", check.message);
    return { value: encrypt(parsed.url), details: compact({ hint: maskPostgresUrl(parsed.target) }) };
}

/**
 * Checks a Twilio Account SID, Auth Token and sender with Twilio, so a mistyped one is caught when it is saved and not
 * on the first text. Only an answer that says one of them is wrong stops it being saved. Returns what to keep beside the token.
 */
async function verifyTwilio(accountSid: string, token: string, senderText: string): Promise<CredentialDetails> {
    const parsed = parseSender(senderText);
    if (!parsed.ok) throw fieldError("sender", parsed.message);
    const check = await checkTwilio(accountSid, token, parsed.sender);
    if (!check.ok && check.definitive) throw fieldError(check.field, check.message);
    return { accountSid, sender: parsed.sender.value, ...(check.ok ? { accountName: check.name ?? undefined, accountType: check.type ?? undefined } : {}) };
}

/** Checks a Meta app with Meta itself, so a mistyped ID or secret is caught here, not halfway through connecting. */
async function verifyMetaApp(appId: string, appSecret: string) {
    const check = await checkMetaApp(appId, appSecret);
    if (check.ok) return check.name ?? undefined;
    throw check.field ? fieldError(check.field, check.message) : new TRPCError({ code: "BAD_GATEWAY", message: check.message });
}

/**
 * Credentials saved before keys got a hint get one the first time they are listed.
 * updatedAt is kept: adding a hint is not an edit.
 */
async function addMissingHints<T extends { id: string; type: CredentialType; details: unknown }>(rows: T[]) {
    // Never for an app: part of its secret must not be shown.
    const missing = rows.filter((row) => !isAppCredential(row.type) && !readDetails(row.details).hint);
    if (!missing.length) return rows;
    const secrets = await prisma.credential.findMany({
        where: { id: { in: missing.map((row) => row.id) } },
        select: { id: true, value: true, updatedAt: true },
    });
    const hints = new Map<string, string>();
    await Promise.all(secrets.map(async ({ id, value, updatedAt }) => {
        let hint: string;
        try {
            hint = hintFor(missing.find((row) => row.id === id)!.type, decrypt(value));
        } catch {
            return; // Stored under an older encryption secret: nothing to show.
        }
        hints.set(id, hint);
        const kept = readDetails(missing.find((row) => row.id === id)?.details);
        await prisma.credential.update({ where: { id }, data: { details: { ...kept, hint }, updatedAt } });
    }));
    return rows.map((row) => hints.has(row.id) ? { ...row, details: { ...readDetails(row.details), hint: hints.get(row.id) } } : row);
}

/** How many credentials someone has of each kind. */
async function countOwned(userId: string) {
    const counts = await prisma.credential.groupBy({ by: ["type"], where: { userId }, _count: { _all: true } });
    return Object.fromEntries(counts.map(({ type, _count }) => [type, _count._all])) as Partial<Record<CredentialType, number>>;
}

/** Said when the database has not been told about a new kind of credential, which its own error explains only to us. */
const needsUpdate = (error: unknown): never => {
    if (/invalid input value for enum/i.test(String(error))) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "This kind of key can't be saved until the app's database is updated. Run: npx prisma migrate deploy" });
    }
    throw error;
};

export const credentialsRouter = createTRPCRouter({
    create: pageProcedure("/credentials")
        .input(createInput)
        .mutation(async ({ ctx, input }) => {
            const userId = ctx.auth.user.id;

            if (input.type === CredentialType.META_APP) {
                // Checked with Meta, so a mistyped ID or secret is caught here and not halfway through connecting.
                const appName = await verifyMetaApp(input.appId, input.appSecret);
                return prisma.credential.create({
                    data: {
                        name: input.name,
                        type: input.type,
                        value: encrypt(input.appSecret),
                        details: compact({ appId: input.appId, appName, configId: input.configId }),
                        userId,
                    },
                    select: publicFields,
                });
            }

            if (input.type === CredentialType.LINKEDIN_APP) {
                // LinkedIn has no way to check the pair until someone signs in with it.
                return prisma.credential.create({
                    data: { name: input.name, type: input.type, value: encrypt(input.appSecret), details: compact({ appId: input.appId }), userId },
                    select: publicFields,
                });
            }

            if (input.type === CredentialType.DISCORD_WEBHOOK || input.type === CredentialType.SLACK_WEBHOOK) {
                // Only an address on Discord's or Slack's own host is accepted, and it is stored tidied.
                const url = checkedSecret(input.type, input.value);
                return prisma.credential.create({
                    data: { name: input.name, type: input.type, value: encrypt(url), details: compact({ hint: maskWebhook(url) }), userId },
                    select: publicFields,
                });
            }

            if (input.type === CredentialType.APIFY) {
                // Apify bills the person's own Apify account, which has a free plan.
                const token = checkedSecret(input.type, input.value);
                await verifyApifyToken(token);
                return prisma.credential.create({
                    data: { name: input.name, type: input.type, value: encrypt(token), details: compact({ hint: maskKey(token) }), userId },
                    select: publicFields,
                });
            }

            if (input.type === CredentialType.GITHUB) {
                const token = checkedSecret(input.type, input.value);
                const found = await verifyGithubToken(token);
                return prisma.credential.create({
                    data: { name: input.name, type: input.type, value: encrypt(token), details: compact({ hint: maskGithubToken(token), ...found }), userId },
                    select: publicFields,
                });
            }

            if (input.type === CredentialType.NOTION) {
                const token = checkedSecret(input.type, input.value);
                const found = await verifyNotionToken(token);
                return prisma.credential.create({
                    data: { name: input.name, type: input.type, value: encrypt(token), details: compact({ hint: hintFor(input.type, token), ...found }), userId },
                    select: publicFields,
                });
            }

            if (input.type === CredentialType.YOUTUBE) {
                const key = checkedSecret(input.type, input.value);
                await verifyYoutubeKey(key);
                return prisma.credential.create({
                    data: { name: input.name, type: input.type, value: encrypt(key), details: compact({ hint: maskKey(key) }), userId },
                    select: publicFields,
                });
            }

            if (input.type === CredentialType.TELEGRAM_BOT) {
                const found = await verifyTelegramToken(input.value);
                return prisma.credential.create({
                    data: { name: input.name, type: input.type, value: encrypt(input.value), details: compact({ hint: hintFor(input.type, input.value), ...found }), userId },
                    select: publicFields,
                });
            }

            if (input.type === CredentialType.WHATSAPP) {
                const found = await verifyWhatsApp(input.value, input.phoneNumberId);
                return prisma.credential.create({
                    data: {
                        name: input.name,
                        type: input.type,
                        value: encrypt(input.value),
                        details: compact({ hint: maskKey(input.value), phoneNumberId: input.phoneNumberId, ...found }),
                        userId,
                    },
                    select: publicFields,
                });
            }

            if (input.type === CredentialType.SUPABASE) {
                const found = await verifySupabase(input.projectUrl, input.value);
                return prisma.credential.create({
                    data: { name: input.name, type: input.type, value: encrypt(input.value), details: compact({ hint: maskKey(input.value), ...found }), userId },
                    select: publicFields,
                });
            }

            if (input.type === CredentialType.REDIS) {
                // The whole URL is the secret: it holds the password. Only where it points is kept beside it.
                const found = await verifyRedis(input.value);
                return prisma.credential.create({
                    data: { name: input.name, type: input.type, value: encrypt(input.value), details: compact(found), userId },
                    select: publicFields,
                });
            }

            if (input.type === CredentialType.VECTOR_DB) {
                // The whole URL is the secret here too.
                const found = await verifyPostgres(input.value);
                return prisma.credential.create({ data: { name: input.name, type: input.type, userId, ...found }, select: publicFields }).catch(needsUpdate);
            }

            if (input.type === CredentialType.TWILIO) {
                const found = await verifyTwilio(input.accountSid, input.value, input.sender);
                return prisma.credential.create({
                    data: { name: input.name, type: input.type, value: encrypt(input.value), details: compact({ hint: hintFor(input.type, input.value), ...found }), userId },
                    select: publicFields,
                });
            }

            // The AI and voice keys, for every account: nothing here is paid.
            await verifyApiKey(input.type, input.value);
            return prisma.credential.create({
                data: {
                    name: input.name,
                    type: input.type,
                    value: encrypt(input.value),
                    details: compact({ hint: maskKey(input.value), accountId: input.type === CredentialType.CLOUDFLARE ? input.accountId : undefined }),
                    userId,
                },
                select: publicFields,
            }).catch(needsUpdate);
        }),

    remove: pageProcedure("/credentials")
        .input(z.object({ id: z.string() }))
        .mutation(({ ctx, input }) => {
            // Steps that used it keep their settings but lose the link; accounts connected through an app are removed.
            return prisma.credential.delete({
                where: { id: input.id, userId: ctx.auth.user.id },
                select: publicFields,
            });
        }),

    // Type is fixed after creation so nodes already using the credential stay valid.
    update: pageProcedure("/credentials")
        .input(z.object({
            id: z.string(),
            name: nameSchema,
            // API keys: omit (or leave empty) to keep the saved key.
            value: z.string().trim().optional(),
            // Meta and LinkedIn apps (the id is checked per type below). Leave appSecret empty to keep the saved secret.
            appId: z.string().trim().optional(),
            appSecret: z.string().trim().optional(),
            configId: configIdSchema.optional(),
            // Cloudflare.
            accountId: accountIdSchema.optional(),
            // WhatsApp: the business phone number messages are sent from.
            phoneNumberId: phoneNumberIdSchema.optional(),
            // Supabase: the project the key belongs to (checked below).
            projectUrl: z.string().trim().optional(),
            // Twilio: the account the token belongs to, and what texts are sent from.
            accountSid: accountSidSchema.optional(),
            sender: z.string().trim().optional(),
        }))
        .mutation(async ({ ctx, input }) => {
            const userId = ctx.auth.user.id;
            const existing = await prisma.credential.findFirst({ where: { id: input.id, userId }, select: { type: true, details: true, value: true } });
            if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "This credential no longer exists." });

            const saved = readDetails(existing.details);
            let value: string | undefined;
            let details: CredentialDetails | undefined;
            let appChanged = false;

            if (isAppCredential(existing.type)) {
                const meta = existing.type === CredentialType.META_APP;
                const checked = input.appId === undefined ? null : (meta ? appIdSchema : clientIdSchema).safeParse(input.appId);
                if (checked && !checked.success) throw fieldError("appId", checked.error.issues[0].message);
                const appId = input.appId ?? saved.appId ?? "";
                appChanged = appId !== saved.appId;
                const appSecret = input.appSecret || undefined;
                if (appSecret && /\s/.test(appSecret)) throw fieldError("appSecret", "Remove the spaces: paste just the secret");
                if (appChanged && !appSecret) throw fieldError("appSecret", `Each app has its own secret: paste the ${meta ? "App Secret" : "Client Secret"} of this app too.`);
                let appName = saved.appName;
                if (appSecret) {
                    if (meta) appName = await verifyMetaApp(appId, appSecret);
                    value = encrypt(appSecret);
                }
                details = compact({ appId, appName, configId: meta ? input.configId ?? saved.configId : undefined });
            } else if (existing.type === CredentialType.TELEGRAM_BOT) {
                // Only a new token changes anything: the name is kept apart.
                if (input.value) {
                    const parsed = botTokenSchema.safeParse(input.value);
                    if (!parsed.success) throw fieldError("value", parsed.error.issues[0].message);
                    const found = await verifyTelegramToken(parsed.data);
                    value = encrypt(parsed.data);
                    details = compact({ hint: hintFor(existing.type, parsed.data), ...found });
                }
            } else if (existing.type === CredentialType.WHATSAPP) {
                const secret = input.value ? checkedSecret(existing.type, input.value) : undefined;
                const phoneNumberId = input.phoneNumberId ?? saved.phoneNumberId ?? "";
                if (secret || phoneNumberId !== saved.phoneNumberId) {
                    // A new number is checked with the saved token, so that is read back (it may predate the current encryption secret).
                    let token = secret;
                    if (!token) {
                        try {
                            token = decrypt(existing.value);
                        } catch {
                            throw fieldError("value", "The saved token could not be read. Paste the access token again.");
                        }
                    }
                    const found = await verifyWhatsApp(token, phoneNumberId);
                    if (secret) value = encrypt(secret);
                    details = compact({ hint: secret ? maskKey(secret) : saved.hint, phoneNumberId, ...found });
                }
            } else if (existing.type === CredentialType.SUPABASE) {
                const secret = input.value ? checkedSecret(existing.type, input.value) : undefined;
                const parsed = parseProjectUrl(input.projectUrl ?? saved.projectUrl ?? "");
                if (!parsed.ok) throw fieldError("projectUrl", parsed.message);
                if (secret || parsed.url !== saved.projectUrl) {
                    // A new project address is checked with the saved key, so that is read back (it may predate the current encryption secret).
                    let key = secret;
                    if (!key) {
                        try {
                            key = decrypt(existing.value);
                        } catch {
                            throw fieldError("value", "The saved key could not be read. Paste the API key again.");
                        }
                    }
                    const found = await verifySupabase(parsed.url, key);
                    if (secret) value = encrypt(secret);
                    details = compact({ hint: secret ? maskKey(secret) : saved.hint, ...found });
                }
            } else if (existing.type === CredentialType.REDIS) {
                // Only a new URL changes anything: the name is kept apart.
                if (input.value) {
                    const found = await verifyRedis(input.value);
                    value = encrypt(input.value);
                    details = compact(found);
                }
            } else if (existing.type === CredentialType.VECTOR_DB) {
                if (input.value) ({ value, details } = await verifyPostgres(input.value));
            } else if (existing.type === CredentialType.TWILIO) {
                const secret = input.value ? checkedSecret(existing.type, input.value) : undefined;
                const accountSid = input.accountSid ?? saved.accountSid ?? "";
                const parsed = parseSender(input.sender ?? saved.sender ?? "");
                if (!parsed.ok) throw fieldError("sender", parsed.message);
                if (secret || accountSid !== saved.accountSid || parsed.sender.value !== saved.sender) {
                    // A token belongs to one account, so moving a credential to another account needs that account's token.
                    if (!secret && accountSid !== saved.accountSid) throw fieldError("value", "Each account has its own Auth Token: paste this account's token too.");
                    // A new sender is checked with the saved token, so that is read back (it may predate the current encryption secret).
                    let token = secret;
                    if (!token) {
                        try {
                            token = decrypt(existing.value);
                        } catch {
                            throw fieldError("value", "The saved Auth Token could not be read. Paste it again.");
                        }
                    }
                    const found = await verifyTwilio(accountSid, token, parsed.sender.value);
                    if (secret) value = encrypt(secret);
                    details = compact({ hint: secret ? hintFor(existing.type, secret) : saved.hint, ...found });
                }
            } else {
                const secret = input.value ? checkedSecret(existing.type, input.value) : undefined;
                if (secret) await verifyApiKey(existing.type, secret);
                if (secret && existing.type === CredentialType.APIFY) await verifyApifyToken(secret);
                if (secret && existing.type === CredentialType.YOUTUBE) await verifyYoutubeKey(secret);
                const github = secret && existing.type === CredentialType.GITHUB ? await verifyGithubToken(secret) : undefined;
                const notion = secret && existing.type === CredentialType.NOTION ? await verifyNotionToken(secret) : undefined;
                if (secret) value = encrypt(secret);
                const hint = secret ? hintFor(existing.type, secret) : saved.hint;
                const accountId = existing.type === CredentialType.CLOUDFLARE ? input.accountId ?? saved.accountId : undefined;
                if (secret || accountId !== saved.accountId) {
                    details = compact({
                        hint,
                        accountId,
                        ...(existing.type === CredentialType.GITHUB ? { username: github?.username ?? saved.username } : {}),
                        // A new token may belong to another workspace, so the saved name is not carried over.
                        ...(existing.type === CredentialType.NOTION ? { accountName: notion?.accountName } : {}),
                    });
                }
            }

            return prisma.$transaction(async (tx) => {
                const credential = await tx.credential.update({
                    where: { id: input.id, userId },
                    data: { name: input.name, ...(value ? { value } : {}), ...(details ? { details } : {}) },
                    select: publicFields,
                });
                // Tokens belong to the app that issued them: another app cannot use them.
                const pages = appChanged && existing.type === CredentialType.META_APP ? await tx.metaPage.deleteMany({ where: { credentialId: input.id } }) : { count: 0 };
                const profiles = appChanged && existing.type === CredentialType.LINKEDIN_APP ? await tx.linkedInAccount.deleteMany({ where: { credentialId: input.id } }) : { count: 0 };
                return { ...credential, disconnectedPages: pages.count, disconnectedProfiles: profiles.count };
            });
        }),

    // Asks the service whether a saved key still works. It costs nothing and uses nothing up.
    check: pageProcedure("/credentials")
        .input(z.object({ id: z.string() }))
        .mutation(async ({ ctx, input }) => {
            const credential = await prisma.credential.findFirst({ where: { id: input.id, userId: ctx.auth.user.id }, select: { type: true, value: true, details: true } });
            if (!credential) throw new TRPCError({ code: "NOT_FOUND", message: "This credential no longer exists." });
            let secret: string;
            try {
                secret = decrypt(credential.value);
            } catch {
                return { ok: false as const, definitive: true, message: "The saved key could not be read. Edit the credential and paste it again." };
            }
            return checkCredential(credential.type, secret, readDetails(credential.details));
        }),

    // Posts a short message through a saved webhook, so it can be tried before any workflow uses it.
    sendTest: pageProcedure("/credentials")
        .input(z.object({ id: z.string() }))
        .mutation(async ({ ctx, input }) => {
            const credential = await prisma.credential.findFirst({ where: { id: input.id, userId: ctx.auth.user.id }, select: { type: true, value: true } });
            if (!credential) throw new TRPCError({ code: "NOT_FOUND", message: "This credential no longer exists." });
            if (!isWebhookType(credential.type)) throw new TRPCError({ code: "BAD_REQUEST", message: "Only a webhook can be tried this way." });
            return sendTestMessage(credential.type, credential.value);
        }),

    // The chats that wrote to a Telegram bot lately, so a chat number can be picked instead of dug out of Telegram.
    telegramChats: pageProcedure("/credentials", "/workflows")
        .input(z.object({ id: z.string() }))
        .mutation(async ({ ctx, input }) => {
            const credential = await prisma.credential.findFirst({ where: { id: input.id, userId: ctx.auth.user.id, type: CredentialType.TELEGRAM_BOT }, select: { value: true } });
            if (!credential) throw new TRPCError({ code: "NOT_FOUND", message: "This Telegram bot no longer exists." });
            let token: string;
            try {
                token = decrypt(credential.value);
            } catch {
                throw new TRPCError({ code: "BAD_REQUEST", message: "The saved bot token could not be read. Paste it again under Credentials." });
            }
            const found = await findTelegramChats(token);
            if (!found.ok) throw new TRPCError({ code: "BAD_GATEWAY", message: found.message });
            return { chats: found.chats };
        }),

    getOne: pageProcedure("/credentials")
        .input(z.object({ id: z.string() }))
        .query(async ({ ctx, input }) => {
            const credential = await prisma.credential.findFirst({
                where: { id: input.id, userId: ctx.auth.user.id },
                select: {
                    ...publicFields,
                    node: { select: { workflow: { select: { id: true, name: true } } } },
                    metaPages: { select: { pageId: true, name: true, instagramUsername: true, connectedBy: true }, orderBy: { name: "asc" } },
                    linkedInAccounts: { select: { memberId: true, name: true, expiresAt: true }, orderBy: { name: "asc" } },
                },
            });
            if (!credential) throw new TRPCError({ code: "NOT_FOUND", message: "This credential does not exist, or it is not yours." });

            const [{ node, metaPages, linkedInAccounts, details, ...rest }] = await addMissingHints([credential]);
            const workflows = new Map<string, { id: string; name: string; steps: number }>();
            for (const { workflow } of node) {
                const entry = workflows.get(workflow.id) ?? { ...workflow, steps: 0 };
                entry.steps += 1;
                workflows.set(workflow.id, entry);
            }
            return {
                ...rest,
                details: readDetails(details),
                workflows: [...workflows.values()].sort((a, b) => a.name.localeCompare(b.name)),
                pages: metaPages,
                profiles: linkedInAccounts.map((profile) => ({ ...profile, ended: profile.expiresAt <= new Date() })),
            };
        }),

    getMany: pageProcedure("/credentials")
        .input(z.object({
            page: z.number().int().min(1).optional().default(PAGINATION.DEFAULT_PAGE),
            pageSize: z
                .number()
                .int()
                .min(PAGINATION.MIN_PAGE_SIZE)
                .max(PAGINATION.MAX_PAGE_SIZE)
                .default(PAGINATION.DEFAULT_PAGE_SIZE),
            search: z.string().trim().max(200).optional().default(""),
            kind: z.enum(CREDENTIAL_CATEGORIES).nullish(),
        }))
        .query(async ({ ctx, input }) => {
            const { page, pageSize, search, kind } = input;
            const userId = ctx.auth.user.id;
            const counting = countOwned(userId);

            // A search looks at the service as well as the name. Only services they have are asked for: a database that
            // was not updated yet refuses a kind it doesn't know.
            const wanted = async () => {
                const types = (Object.keys(await counting) as CredentialType[]).filter((type) => !kind || CREDENTIAL_TYPES[type].category === kind);
                return {
                    userId,
                    type: { in: types },
                    ...(search ? { OR: [
                        { name: { contains: search, mode: "insensitive" as const } },
                        { type: { in: types.filter((type) => matchesType(type, search)) } },
                    ] } : {}),
                };
            };
            const filtered = Boolean(search || kind);
            const where = filtered ? await wanted() : { userId };

            const [rows, matching, owned] = await Promise.all([
                prisma.credential.findMany({
                    where,
                    take: pageSize,
                    skip: (page - 1) * pageSize,
                    orderBy: { updatedAt: "desc" },
                    select: {
                        ...publicFields,
                        node: { select: { workflowId: true } },
                        metaPages: { select: { instagramId: true } },
                        linkedInAccounts: { select: { id: true } },
                    },
                }),
                filtered ? prisma.credential.count({ where }) : null,
                counting,
            ]);
            const allCount = Object.values(owned).reduce((total, count) => total + count, 0);
            const totalCount = matching ?? allCount;

            const items = (await addMissingHints(rows)).map(({ node, metaPages, linkedInAccounts, details, ...credential }) => ({
                ...credential,
                details: readDetails(details),
                usage: { steps: node.length, workflows: new Set(node.map((step) => step.workflowId)).size },
                connected: { pages: metaPages.length, instagram: metaPages.filter((metaPage) => metaPage.instagramId).length, profiles: linkedInAccounts.length },
            }));
            const totalPages = Math.ceil(totalCount / pageSize);

            return { items, totalCount, allCount, owned, totalPages, page, hasNextPage: page < totalPages, hasPrevPage: page > 1 };
        }),

    // How many of each kind they have, to show beside the services when adding another.
    owned: pageProcedure("/credentials").query(({ ctx }) => countOwned(ctx.auth.user.id)),

    getByType: protectedProcedure
        .input(z.object({ type: z.enum(CredentialType) }))
        .query(async ({ ctx, input }) => {
            const rows = await prisma.credential.findMany({
                where: { type: input.type, userId: ctx.auth.user.id },
                orderBy: { updatedAt: "desc" },
                select: publicFields,
            });
            return (await addMissingHints(rows)).map((credential) => ({ ...credential, details: readDetails(credential.details) }));
        }),
});
