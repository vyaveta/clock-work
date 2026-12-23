import "server-only";
import type { CredentialType } from "@/lib/generated/prisma/enums";
import { CREDENTIAL_TYPES } from "../credential-types";

/**
 * Asks a service whether a key works, with a call that costs nothing and uses nothing up, like listing its models.
 * Used when a key is saved, and by "Check" on the Credentials page.
 */
export type KeyCheck =
    /** `note`: something worth knowing, like how much of a free plan is left. */
    | { ok: true; note?: string }
    /** `definitive`: the service itself said no. Otherwise it could not be asked, which proves nothing. */
    | { ok: false; definitive: boolean; message: string };

type Fetcher = typeof fetch;

type Probe = {
    url: string;
    headers: (key: string) => Record<string, string>;
    /** What a good answer says about the account. */
    note?: (body: Record<string, unknown>) => string | undefined;
};

const bearer = (key: string) => ({ Authorization: `Bearer ${key}` });
const google = (key: string) => ({ "X-Goog-Api-Key": key });

const count = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.round(value)) : null;

/** "Free plan, 8,120 of 10,000 characters left until 4 January". */
function elevenLabsPlan(body: Record<string, unknown>) {
    const limit = count(body.character_limit);
    const used = count(body.character_count);
    if (limit === null || used === null) return undefined;
    const tier = typeof body.tier === "string" && body.tier ? `${body.tier[0].toUpperCase()}${body.tier.slice(1)} plan` : "";
    const reset = count(body.next_character_count_reset_unix);
    const until = reset ? ` until ${new Date(reset * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" })}` : "";
    return `${tier ? `${tier}, ` : ""}${Math.max(0, limit - used).toLocaleString("en-US")} of ${limit.toLocaleString("en-US")} characters left${until}`;
}

const PROBES: Partial<Record<CredentialType, Probe>> = {
    GEMINI: { url: "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1", headers: google },
    GROQ: { url: "https://api.groq.com/openai/v1/models", headers: bearer },
    // Its list of models is public, so this asks about the key itself.
    OPENROUTER: { url: "https://openrouter.ai/api/v1/key", headers: bearer },
    OPENAI: { url: "https://api.openai.com/v1/models", headers: bearer },
    ANTHROPIC: { url: "https://api.anthropic.com/v1/models?limit=1", headers: (key) => ({ "x-api-key": key, "anthropic-version": "2023-06-01" }) },
    ELEVENLABS: { url: "https://api.elevenlabs.io/v1/user/subscription", headers: (key) => ({ "xi-api-key": key }), note: elevenLabsPlan },
    GOOGLE_TTS: { url: "https://texttospeech.googleapis.com/v1/voices?languageCode=en-US", headers: google },
};

/** Google says why in `details[].reason`; the others in a code or a status. All of it, as one text to look through. */
function reasonsIn(body: unknown) {
    const found: string[] = [];
    const walk = (value: unknown, depth: number) => {
        if (depth > 5 || !value || typeof value !== "object") return;
        for (const [key, item] of Object.entries(value)) {
            if (typeof item === "string" && /^(reason|status|code|type)$/.test(key)) found.push(item);
            else walk(item, depth + 1);
        }
    };
    walk(body, 0);
    return found.join(" ");
}

function refusal(type: CredentialType, status: number, body: unknown): KeyCheck {
    const { label } = CREDENTIAL_TYPES[type];
    const reasons = reasonsIn(body);
    const no = (message: string): KeyCheck => ({ ok: false, definitive: true, message });

    // An ElevenLabs key can be limited to some of its features. It is still a good key.
    if (/missing_permissions/.test(reasons)) return { ok: true, note: "Works. It is a limited key: let it use Text to Speech, Speech to Text and Voices (read)" };
    if (/API_KEY_INVALID/.test(reasons) || status === 401) return no(`${label} does not accept this key. Check that you copied all of it.`);
    if (/SERVICE_DISABLED/.test(reasons)) {
        return no(type === "GOOGLE_TTS"
            ? 'Turn on "Cloud Text-to-Speech API" for this key\'s project in Google Cloud, wait a minute, then try again.'
            : `Turn on the ${label} API for this key's project, then try again.`);
    }
    if (/BILLING_DISABLED/.test(reasons)) return no("Google Cloud needs a billing account on this key's project before it will speak, even for the free characters.");
    if (/API_KEY_SERVICE_BLOCKED/.test(reasons)) return no(`This key is limited to other services. Let it use ${label}, or make another.`);
    if (/API_KEY_(HTTP_REFERRER|IP_ADDRESS)_BLOCKED/.test(reasons)) return no("This key only works from certain places. Remove that restriction: the app calls the service from its server.");
    if (status === 429) return { ok: true, note: "Works, but it is over its limit right now" };
    return { ok: false, definitive: false, message: `${label} could not check the key just now.` };
}

/** Checks an AI or voice key. Null for the services that have no free way to ask. */
export async function checkKey(type: CredentialType, key: string, fetcher: Fetcher = fetch): Promise<KeyCheck | null> {
    const probe = PROBES[type];
    if (!probe) return null;
    try {
        const response = await fetcher(probe.url, { headers: probe.headers(key), signal: AbortSignal.timeout(12_000), redirect: "error" });
        const body: unknown = await response.json().catch(() => null);
        if (!response.ok) return refusal(type, response.status, body);
        return { ok: true, note: body && typeof body === "object" ? probe.note?.(body as Record<string, unknown>) : undefined };
    } catch {
        return { ok: false, definitive: false, message: `Could not reach ${CREDENTIAL_TYPES[type].label} to check the key.` };
    }
}
