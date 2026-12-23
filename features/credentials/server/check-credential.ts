import "server-only";
import { checkTelegramToken } from "@/features/chat/server/telegram";
import { checkTwilio } from "@/features/chat/server/twilio";
import { checkWhatsAppToken } from "@/features/chat/server/whatsapp";
import { parseSender } from "@/features/chat/sms";
import { checkVectorDatabase } from "@/features/databases/server/postgres";
import { checkRedis } from "@/features/databases/server/redis";
import { checkSupabase } from "@/features/databases/server/supabase";
import { checkToken as checkApifyToken } from "@/features/executions/components/apify/api";
import { checkNotionToken } from "@/features/executions/components/notion/client";
import { checkGithubToken } from "@/features/github/server/api";
import { checkMetaApp } from "@/features/meta/server/graph";
import { checkYoutubeKey } from "@/features/youtube/server/api";
import type { CredentialType } from "@/lib/generated/prisma/enums";
import { CREDENTIAL_TYPES, secretWord, type CredentialDetails } from "../credential-types";
import { checkKey, type KeyCheck } from "./check-key";

const nothingFree = (type: CredentialType): KeyCheck => ({
    ok: false,
    definitive: false,
    message: `${CREDENTIAL_TYPES[type].label} has no free way to check a ${secretWord(type)}. You will see when it is used.`,
});

/** Checks a saved credential of any kind, for the "Check" button. */
export async function checkCredential(type: CredentialType, secret: string, details: CredentialDetails): Promise<KeyCheck> {
    const check = await checkKey(type, secret);
    if (check) return check;
    switch (type) {
        case "GITHUB": {
            const found = await checkGithubToken(secret);
            return found.ok ? { ok: true, note: found.login ? `Works, for @${found.login}` : undefined } : found;
        }
        case "NOTION": {
            const found = await checkNotionToken(secret);
            return found.ok ? { ok: true, note: found.workspace ? `Works, for ${found.workspace}` : undefined } : found;
        }
        case "YOUTUBE":
            return checkYoutubeKey(secret);
        case "TELEGRAM_BOT": {
            const found = await checkTelegramToken(secret);
            return found.ok ? { ok: true, note: found.username ? `Works, for @${found.username}` : undefined } : found;
        }
        case "WHATSAPP": {
            const found = await checkWhatsAppToken(secret, details.phoneNumberId ?? "");
            return found.ok ? { ok: true, note: found.phone ? `Works, for ${found.phone}` : undefined } : found;
        }
        case "TWILIO": {
            const parsed = parseSender(details.sender ?? "");
            if (!parsed.ok) return { ok: false, definitive: true, message: parsed.message };
            const found = await checkTwilio(details.accountSid ?? "", secret, parsed.sender);
            return found.ok ? { ok: true, note: found.name ? `Works, for ${found.name}` : undefined } : found;
        }
        case "SUPABASE": {
            const found = await checkSupabase(details.projectUrl ?? "", secret);
            return found.ok ? { ok: true } : found;
        }
        case "REDIS": {
            const found = await checkRedis(secret);
            // A server can be asleep or away, so this is never the key's last word.
            return found.ok ? { ok: true } : { ...found, definitive: false };
        }
        case "VECTOR_DB": {
            const found = await checkVectorDatabase(secret);
            // The same here: a free database can be paused.
            return found.ok ? found : { ...found, definitive: false };
        }
        case "APIFY": {
            const found = await checkApifyToken(secret);
            if (found.ok === true) return { ok: true };
            return found.ok === false
                ? { ok: false, definitive: true, message: found.message }
                : { ok: false, definitive: false, message: "Could not reach Apify to check the token." };
        }
        case "META_APP": {
            const found = await checkMetaApp(details.appId ?? "", secret);
            return found.ok
                ? { ok: true, note: found.name ? `Works, for ${found.name}` : undefined }
                : { ok: false, definitive: found.field !== null, message: found.message };
        }
        default:
            return nothingFree(type);
    }
}
