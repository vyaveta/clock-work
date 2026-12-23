import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CredentialType } from "@/lib/generated/prisma/enums";
import { CREDENTIAL_CATEGORIES, CREDENTIAL_TYPES, CREDENTIAL_TYPE_ORDER, matchesType, typesOfSecret } from "./credential-types";

const search = (text: string) => CREDENTIAL_TYPE_ORDER.filter((type) => matchesType(type, text));
const long = "a1b2c3d4e5f6a7b8c9d0a1b2c3d4e5f6a7b8";

describe("finding a service", () => {
    it("lists every service once, in a kind that is shown", () => {
        assert.deepEqual([...CREDENTIAL_TYPE_ORDER].sort(), Object.keys(CREDENTIAL_TYPES).sort());
        for (const type of CREDENTIAL_TYPE_ORDER) assert.ok(CREDENTIAL_CATEGORIES.includes(CREDENTIAL_TYPES[type].category), type);
    });

    it("finds each one by its name, in any case", () => {
        for (const type of CREDENTIAL_TYPE_ORDER) assert.ok(search(CREDENTIAL_TYPES[type].label.toUpperCase()).includes(type), type);
    });

    it("finds them by what they are for", () => {
        assert.deepEqual(search("speech"), ["GEMINI", "GROQ", "ELEVENLABS", "GOOGLE_TTS"]);
        assert.deepEqual(search("sms"), ["TWILIO"]);
        assert.deepEqual(search("chatgpt"), ["OPENAI"]);
        assert.deepEqual(search("google voice"), ["GEMINI", "GOOGLE_TTS"]);
        assert.deepEqual(search("pdf"), ["VECTOR_DB"]);
        assert.deepEqual(search("neon"), ["VECTOR_DB"]);
        assert.deepEqual(search("supabase"), ["VECTOR_DB", "SUPABASE"]);
        assert.deepEqual(search("nothing like this"), []);
    });
});

describe("telling what a pasted key opens", () => {
    it("knows the ones that start in a way of their own", () => {
        const keys: [string, CredentialType[]][] = [
            [`gsk_${long}`, ["GROQ"]],
            [`sk-or-v1-${long}`, ["OPENROUTER"]],
            [`sk-ant-api03-${long}`, ["ANTHROPIC"]],
            [`sk-proj-${long}`, ["OPENAI"]],
            [`nvapi-${long}`, ["NVIDIA"]],
            [`sk_${long}`, ["ELEVENLABS"]],
            [`123456789:AAH${long}`, ["TELEGRAM_BOT"]],
            [`github_pat_${long}`, ["GITHUB"]],
            [`ghp_${long}`, ["GITHUB"]],
            [`ntn_${long}`, ["NOTION"]],
            [`apify_api_${long}`, ["APIFY"]],
            [`sb_secret_${long}`, ["SUPABASE"]],
            ["rediss://default:password@host.upstash.io:6379", ["REDIS"]],
            ["postgresql://me:secret@ep-cool-1234.eu-central-1.aws.neon.tech/neondb?sslmode=require", ["VECTOR_DB"]],
            ["psql 'postgresql://me:secret@ep-cool-1234.eu-central-1.aws.neon.tech/neondb?sslmode=require'", ["VECTOR_DB"]],
            ['DATABASE_URL="postgres://me:secret@ep-cool-1234.eu-central-1.aws.neon.tech/neondb"', ["VECTOR_DB"]],
            ["https://discord.com/api/webhooks/123456789012345678/abcdef", ["DISCORD_WEBHOOK"]],
            ["https://hooks.slack.com/services/T000/B000/abcdef", ["SLACK_WEBHOOK"]],
        ];
        for (const [key, types] of keys) assert.deepEqual(typesOfSecret(`  ${key}\n`), types, key);
    });

    it("asks which one when a key could be for several", () => {
        assert.deepEqual(typesOfSecret(`AIza${long}`), ["GEMINI", "GOOGLE_TTS", "YOUTUBE"]);
    });

    it("leaves searches and unknown keys alone", () => {
        for (const text of ["", "groq", "a key for my telegram bot", long, `sk_test_${long}`, "https://example.com/some/long/address"]) assert.deepEqual(typesOfSecret(text), [], text);
    });
});
