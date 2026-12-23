import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { checkKey } from "./server/check-key";

type Seen = { url: string; headers: Record<string, string> };

const answering = (status: number, body: unknown, seen: Seen[] = []) =>
    (async (url: string, init: { headers: Record<string, string> }) => {
        seen.push({ url, headers: init.headers });
        return new Response(JSON.stringify(body), { status });
    }) as unknown as typeof fetch;

describe("checking a key when it is saved", () => {
    it("sends the key in a header, never in the address", async () => {
        for (const type of ["GEMINI", "GROQ", "OPENROUTER", "OPENAI", "ANTHROPIC", "ELEVENLABS", "GOOGLE_TTS"] as const) {
            const seen: Seen[] = [];
            const check = await checkKey(type, "secret-key-123", answering(200, {}, seen));
            assert.equal(check?.ok, true, type);
            assert.doesNotMatch(seen[0].url, /secret-key-123/);
            assert.ok(Object.values(seen[0].headers).some((value) => value.includes("secret-key-123")), type);
        }
    });

    it("blocks only a key the service itself refuses", async () => {
        const google = (reason: string) => ({ error: { code: 400, status: "INVALID_ARGUMENT", details: [{ reason }] } });
        const refused: [Parameters<typeof checkKey>[0], number, unknown, RegExp][] = [
            ["GEMINI", 400, google("API_KEY_INVALID"), /does not accept/],
            // Gemini's newer addresses answer with a list.
            ["GEMINI", 400, [google("API_KEY_INVALID")], /does not accept/],
            ["GROQ", 401, { error: { code: "invalid_api_key" } }, /does not accept/],
            ["ELEVENLABS", 401, { detail: { status: "invalid_api_key" } }, /does not accept/],
            ["GOOGLE_TTS", 403, google("SERVICE_DISABLED"), /Turn on "Cloud Text-to-Speech API"/],
            ["GOOGLE_TTS", 403, google("BILLING_DISABLED"), /billing account/],
        ];
        for (const [type, status, body, says] of refused) {
            const check = await checkKey(type, "k", answering(status, body));
            assert.ok(check && !check.ok && check.definitive, type);
            assert.match(check.message, says);
        }
    });

    it("does not blame the key for trouble elsewhere", async () => {
        const busy = await checkKey("GROQ", "k", answering(503, {}));
        assert.ok(busy && !busy.ok && !busy.definitive);
        const offline = await checkKey("GROQ", "k", (async () => { throw new Error("offline"); }) as unknown as typeof fetch);
        assert.ok(offline && !offline.ok && !offline.definitive);
        // Out of quota is still a working key.
        assert.equal((await checkKey("GEMINI", "k", answering(429, {})))?.ok, true);
        // So is one that may only do some things.
        assert.equal((await checkKey("ELEVENLABS", "k", answering(401, { detail: { status: "missing_permissions" } })))?.ok, true);
    });

    it("says how much of an ElevenLabs plan is left", async () => {
        const check = await checkKey("ELEVENLABS", "k", answering(200, { tier: "free", character_count: 1880, character_limit: 10000, next_character_count_reset_unix: 1799020800 }));
        assert.deepEqual(check, { ok: true, note: "Free plan, 8,120 of 10,000 characters left until 4 January" });
    });

    it("has nothing to ask for the services that offer no free check", async () => {
        assert.equal(await checkKey("NVIDIA", "k"), null);
        assert.equal(await checkKey("CLOUDFLARE", "k"), null);
    });
});
