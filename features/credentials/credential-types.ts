import type { CredentialType } from "@/lib/generated/prisma/enums";
import { GITHUB_TOKEN_PATTERN, maskGithubToken } from "@/features/github/config";
import { TWILIO_AUTH_TOKEN_PATTERN, maskTwilioToken, shortSender } from "@/features/chat/sms";
import { TELEGRAM_TOKEN_PATTERN, maskTelegramToken } from "@/features/chat/telegram";
import { isWebhookType, maskWebhook, type WebhookCredentialType } from "@/features/chat/webhooks";
import { maskPostgresUrl, parsePostgresUrl } from "@/features/databases/postgres";
import { maskRedisUrl, parseRedisUrl } from "@/features/databases/redis";
import { SUPABASE_KEY_PATTERN } from "@/features/databases/supabase";
import { NOTION_TOKEN_PATTERN, maskNotionToken } from "@/features/executions/components/notion/config";
import { YOUTUBE_KEY_PATTERN } from "@/features/youtube/config";

/** In the order the services are listed in. */
export const CREDENTIAL_CATEGORIES = ["ai", "voice", "chat", "social", "data", "web"] as const;
export type CredentialCategory = (typeof CREDENTIAL_CATEGORIES)[number];

/** What the service itself charges: nothing, nothing up to a limit, or from the first use. */
export type Cost = "free" | "free tier" | "paid";

type CredentialTypeInfo = {
    /** The service: "Groq". */
    label: string;
    /** What is saved for it: "API key", or "App ID and secret". */
    kind: string;
    logo: string | null;
    category: CredentialCategory;
    cost: Cost;
    /** One line in the list of services. */
    blurb: string;
    /** More words people look for it by. */
    also?: string;
    /** A sentence on the steps that use it, or that none does yet. */
    usedBy: string;
    placeholder: string;
    /** Where people make one. */
    getUrl: string;
    getLabel: string;
    /** A loose shape check. A key that fails it only gets a warning: formats change. */
    looksRight?: RegExp;
};

export const CREDENTIAL_TYPES: Record<CredentialType, CredentialTypeInfo> = {
    GEMINI: {
        label: "Gemini",
        kind: "API key",
        logo: "/logos/gemini.svg",
        category: "ai",
        cost: "free tier",
        blurb: "Google's Gemini models",
        also: "google ai studio voice speech pika",
        usedBy: "Used by Gemini steps, learning plans, job campaign emails and Pika.",
        // Google has more than one key format (AIza…, AQ.…), so there is no shape check.
        placeholder: "Paste the key from Google AI Studio",
        getUrl: "https://aistudio.google.com/apikey",
        getLabel: "Google AI Studio",
    },
    GROQ: {
        label: "Groq",
        kind: "API key",
        logo: null,
        category: "ai",
        cost: "free tier",
        blurb: "Fast open models",
        also: "llama whisper orpheus voice speech pika",
        usedBy: "Used by Groq steps, learning plans, job campaign emails and Pika.",
        placeholder: "gsk_...",
        getUrl: "https://console.groq.com/keys",
        getLabel: "Groq console",
        looksRight: /^gsk_\w{20,}$/,
    },
    OPENROUTER: {
        label: "OpenRouter",
        kind: "API key",
        logo: null,
        category: "ai",
        cost: "free tier",
        blurb: "Free models from many makers",
        also: "llama deepseek pika",
        usedBy: "Used by OpenRouter steps, learning plans and Pika.",
        placeholder: "sk-or-...",
        getUrl: "https://openrouter.ai/settings/keys",
        getLabel: "OpenRouter keys",
        looksRight: /^sk-or-[\w-]{20,}$/,
    },
    CLOUDFLARE: {
        label: "Cloudflare",
        kind: "API token",
        logo: null,
        category: "ai",
        cost: "free tier",
        blurb: "Workers AI, open models",
        also: "llama pika",
        usedBy: "Used by Cloudflare AI steps, learning plans and Pika.",
        placeholder: "Paste the Workers AI token",
        getUrl: "https://dash.cloudflare.com/?to=/:account/ai/workers-ai",
        getLabel: "Cloudflare's Workers AI page",
    },
    NVIDIA: {
        label: "NVIDIA",
        kind: "API key",
        logo: null,
        category: "ai",
        cost: "free tier",
        blurb: "Open models, free for testing",
        also: "nim llama pika",
        usedBy: "Used by NVIDIA steps, learning plans and Pika. Free for testing only, under NVIDIA's terms.",
        placeholder: "nvapi-...",
        getUrl: "https://build.nvidia.com/settings/api-keys",
        getLabel: "NVIDIA's API keys page",
        looksRight: /^nvapi-[\w-]{20,}$/,
    },
    OPENAI: {
        label: "OpenAI",
        kind: "API key",
        logo: "/logos/openai.svg",
        category: "ai",
        cost: "paid",
        blurb: "GPT models",
        also: "chatgpt pika",
        usedBy: "Used by OpenAI steps, learning plans and Pika.",
        placeholder: "sk-...",
        getUrl: "https://platform.openai.com/api-keys",
        getLabel: "OpenAI platform",
        looksRight: /^sk-[\w-]{20,}$/,
    },
    ANTHROPIC: {
        label: "Anthropic",
        kind: "API key",
        logo: "/logos/anthropic.svg",
        category: "ai",
        cost: "paid",
        blurb: "Claude models",
        also: "pika",
        usedBy: "Used by Anthropic steps, learning plans and Pika.",
        placeholder: "sk-ant-...",
        getUrl: "https://console.anthropic.com/settings/keys",
        getLabel: "Anthropic Console",
        looksRight: /^sk-ant-[\w-]{20,}$/,
    },
    META_APP: {
        label: "Meta app",
        kind: "App ID and secret",
        logo: "/logos/facebook.svg",
        category: "social",
        cost: "free",
        blurb: "Post to Facebook Pages and Instagram",
        usedBy: "Used by Facebook and Instagram steps.",
        placeholder: "",
        getUrl: "https://developers.facebook.com/apps",
        getLabel: "Meta for Developers",
    },
    LINKEDIN_APP: {
        label: "LinkedIn app",
        kind: "Client ID and secret",
        logo: "/logos/linkedin.svg",
        category: "social",
        cost: "free",
        blurb: "Post to your LinkedIn profile",
        usedBy: "Used by LinkedIn steps.",
        placeholder: "",
        getUrl: "https://www.linkedin.com/developers/apps",
        getLabel: "LinkedIn Developers",
    },
    DISCORD_WEBHOOK: {
        label: "Discord",
        kind: "Webhook URL",
        logo: "/logos/discord.svg",
        category: "chat",
        cost: "free",
        blurb: "Post to a Discord channel",
        also: "message",
        usedBy: "Used by Discord steps. A webhook posts to one channel, so save one for each channel.",
        // Checked as an address, not by shape alone: see parseWebhookUrl.
        placeholder: "https://discord.com/api/webhooks/…",
        getUrl: "https://support.discord.com/hc/en-us/articles/228383668-Intro-to-Webhooks",
        getLabel: "Discord's guide to webhooks",
    },
    SLACK_WEBHOOK: {
        label: "Slack",
        kind: "Webhook URL",
        logo: "/logos/slack.svg",
        category: "chat",
        cost: "free",
        blurb: "Post to a Slack channel",
        also: "message",
        usedBy: "Used by Slack steps. A webhook posts to one channel, so save one for each channel.",
        placeholder: "https://hooks.slack.com/services/…",
        getUrl: "https://api.slack.com/apps",
        getLabel: "Slack's apps page",
    },
    APIFY: {
        label: "Apify",
        kind: "API token",
        logo: null,
        category: "web",
        cost: "free tier",
        blurb: "Scrape websites and listings",
        also: "crawler scraper",
        usedBy: "Used by Apify steps. Runs are billed to your own Apify account, which has a free plan.",
        // No shape check: Apify has not promised a format for its tokens.
        placeholder: "Paste the token from the Apify Console",
        getUrl: "https://console.apify.com/settings/integrations",
        getLabel: "Apify Console",
    },
    TELEGRAM_BOT: {
        label: "Telegram",
        kind: "Bot token",
        logo: "/logos/telegram.svg",
        category: "chat",
        cost: "free",
        blurb: "Send messages from your Telegram bot",
        usedBy: "Used by Telegram steps. Bots are free: Telegram charges nothing for them.",
        placeholder: "123456789:AAH…",
        getUrl: "https://t.me/BotFather",
        getLabel: "BotFather in Telegram",
        // Not only a warning here: the token becomes part of an address, so nothing else is saved (see TELEGRAM_TOKEN_PATTERN).
        looksRight: TELEGRAM_TOKEN_PATTERN,
    },
    WHATSAPP: {
        label: "WhatsApp",
        kind: "Access token",
        logo: "/logos/whatsapp.svg",
        category: "chat",
        cost: "free tier",
        blurb: "Message people on WhatsApp",
        also: "meta business",
        usedBy: "Used by WhatsApp steps. Sent through your own WhatsApp Business account: Meta may charge it for some messages.",
        // No shape check: Meta has not promised a format for its tokens.
        placeholder: "Paste the access token from Meta",
        getUrl: "https://developers.facebook.com/apps",
        getLabel: "Meta for Developers",
    },
    SUPABASE: {
        label: "Supabase",
        kind: "API key",
        logo: "/logos/supabase.svg",
        category: "data",
        cost: "free tier",
        blurb: "Read and write your Supabase tables",
        also: "postgres sql database",
        usedBy: "Used by Supabase steps. Supabase has a free plan. The project URL is saved beside the key.",
        placeholder: "Paste the service role or secret key",
        getUrl: "https://supabase.com/dashboard/project/_/settings/api-keys",
        getLabel: "Supabase API keys",
        // A loose check only: the older keys are long JWTs, the newer ones start with sb_secret_ or sb_publishable_.
        looksRight: SUPABASE_KEY_PATTERN,
    },
    REDIS: {
        label: "Redis",
        kind: "Connection URL",
        logo: "/logos/redis.svg",
        category: "data",
        cost: "free tier",
        blurb: "Keys, counters and lists",
        also: "upstash cache database",
        usedBy: "Used by Redis steps. Upstash and Redis Cloud both have a free plan.",
        // Checked as an address (parseRedisUrl), not by a loose shape.
        placeholder: "rediss://default:password@host:6379",
        getUrl: "https://console.upstash.com/redis",
        getLabel: "Upstash console",
    },
    VECTOR_DB: {
        label: "Postgres database",
        kind: "Connection URL",
        logo: null,
        category: "data",
        cost: "free tier",
        blurb: "Your life quests, payments, Secret Keeper vault, files you talk to Pika about, and codebases",
        also: "passwords vault vector vectordb postgresql pgvector neon supabase sql rag pdf word docx embeddings learning goals to-do code codebase money payments rent expenses",
        usedBy: "Your life quests, your payments and your locked Secret Keeper vault are kept in it, the text of the files you talk to Pika about, and your codebases. Neon and Supabase both have a free plan.",
        // Checked as an address (parsePostgresUrl), not by a loose shape.
        placeholder: "postgresql://user:password@host/database",
        getUrl: "https://console.neon.tech",
        getLabel: "Neon's console",
    },
    TWILIO: {
        label: "Twilio",
        kind: "Auth Token",
        logo: "/logos/twilio.svg",
        category: "chat",
        cost: "paid",
        blurb: "Send text messages (SMS)",
        also: "phone",
        usedBy: "Used by Send SMS steps. Twilio bills your own account for each text, and Clock Work adds nothing.",
        placeholder: "Paste the Auth Token from the Twilio Console",
        getUrl: "https://console.twilio.com",
        getLabel: "Twilio Console",
        // A loose check only: a token that is not 32 letters and numbers gets a warning, not a refusal.
        looksRight: TWILIO_AUTH_TOKEN_PATTERN,
    },
    GITHUB: {
        label: "GitHub",
        kind: "Personal access token",
        logo: "/logos/github.svg",
        category: "web",
        cost: "free",
        blurb: "Issues, pull requests, files and releases",
        also: "git code repository",
        usedBy: "Used by GitHub steps. GitHub charges nothing for it.",
        placeholder: "github_pat_… or ghp_…",
        getUrl: "https://github.com/settings/personal-access-tokens/new",
        getLabel: "GitHub token settings",
        // A loose check only: a token that does not look like one gets a warning, not a refusal.
        looksRight: GITHUB_TOKEN_PATTERN,
    },
    NOTION: {
        label: "Notion",
        kind: "Integration token",
        logo: "/logos/notion.svg",
        category: "data",
        cost: "free",
        blurb: "Pages and databases",
        also: "wiki",
        usedBy: "Used by Notion steps. A free Notion workspace works.",
        placeholder: "ntn_…",
        getUrl: "https://app.notion.com/developers/connections",
        getLabel: "Notion's developer portal",
        // A loose check only: a token that does not look like one gets a warning, not a refusal.
        looksRight: NOTION_TOKEN_PATTERN,
    },
    YOUTUBE: {
        label: "YouTube",
        kind: "API key",
        logo: null,
        category: "social",
        cost: "free",
        blurb: "Find videos to learn from",
        also: "google tutorials",
        usedBy: "Used by the Learning campaign to search for videos. It is free, about 100 searches a day.",
        placeholder: "AIza...",
        getUrl: "https://console.cloud.google.com/apis/library/youtube.googleapis.com",
        getLabel: "Google Cloud's YouTube Data API page",
        looksRight: YOUTUBE_KEY_PATTERN,
    },
    ELEVENLABS: {
        label: "ElevenLabs",
        kind: "API key",
        logo: null,
        category: "voice",
        cost: "free tier",
        blurb: "Very natural voices",
        also: "speech tts pika",
        usedBy: "Used by Pika to speak and to listen. The free plan covers a few thousand words of speech a month.",
        placeholder: "sk_...",
        getUrl: "https://elevenlabs.io/app/settings/api-keys",
        getLabel: "ElevenLabs' API keys page",
        looksRight: /^(sk_)?[0-9a-f]{32,}$/i,
    },
    GOOGLE_TTS: {
        label: "Google Text-to-Speech",
        kind: "API key",
        logo: null,
        category: "voice",
        cost: "free tier",
        blurb: "Google Cloud's voices",
        also: "tts pika",
        usedBy: "Used by Pika to speak. About a million characters a month are free, but Google Cloud needs a billing account and charges for more than that.",
        // Google has more than one key format here too, so there is no shape check.
        placeholder: "Paste the key from Google Cloud",
        getUrl: "https://console.cloud.google.com/apis/library/texttospeech.googleapis.com",
        getLabel: "Google Cloud's Text-to-Speech page",
    },
};

/** Picker order: the keys most steps use first. */
export const CREDENTIAL_TYPE_ORDER: CredentialType[] = ["GEMINI", "GROQ", "OPENROUTER", "CLOUDFLARE", "NVIDIA", "OPENAI", "ANTHROPIC", "ELEVENLABS", "GOOGLE_TTS", "META_APP", "LINKEDIN_APP", "DISCORD_WEBHOOK", "SLACK_WEBHOOK", "TELEGRAM_BOT", "WHATSAPP", "TWILIO", "APIFY", "GITHUB", "VECTOR_DB", "SUPABASE", "REDIS", "NOTION", "YOUTUBE"];

/** A webhook address that a chat app made, not a key or an app. Posting through it is free. */
export const isWebhookCredential = (type: CredentialType): type is WebhookCredentialType => isWebhookType(type);

/** A developer app (an id and a secret) that accounts are connected through, not an API key. */
export const isAppCredential = (type: CredentialType) => type === "META_APP" || type === "LINKEDIN_APP";

/** "a Groq", "an OpenRouter". NVIDIA is said "en-vidia". */
export const withArticle = (label: string) => `${/^([AEIOU]|NVIDIA)/.test(label) ? "an" : "a"} ${label}`;

export const CATEGORY_LABELS: Record<CredentialCategory, string> = { ai: "AI models", voice: "Voices", chat: "Chat apps", social: "Social media", data: "Data and notes", web: "Web and code" };

export const CATEGORY_HINTS: Record<CredentialCategory, string> = {
    ai: "For AI steps, learning plans and Pika",
    voice: "For Pika to speak and to listen",
    chat: "To send messages from a workflow",
    social: "To post, and to find videos",
    data: "To read and write your own data",
    web: "To collect from websites and work with GitHub",
};

/** Whether a service is what someone is looking for: every word has to be in what it is called or used for. */
export function matchesType(type: CredentialType, search: string) {
    const { label, kind, blurb, category, also = "" } = CREDENTIAL_TYPES[type];
    const about = `${label} ${kind} ${blurb} ${CATEGORY_LABELS[category]} ${also}`.toLowerCase();
    return search.toLowerCase().split(/\s+/).every((word) => about.includes(word));
}

/** How the keys of each service start. The ones that could be anything, like Twilio's, are left out. */
const STARTS: [RegExp, CredentialType[]][] = [
    [/^gsk_/, ["GROQ"]],
    [/^sk-or-/, ["OPENROUTER"]],
    [/^sk-ant-/, ["ANTHROPIC"]],
    [/^sk-/, ["OPENAI"]],
    [/^nvapi-/, ["NVIDIA"]],
    [/^sk_[0-9a-f]{12}/i, ["ELEVENLABS"]],
    // Google's keys look the same for all of its services.
    [/^(AIza|AQ\.)/, ["GEMINI", "GOOGLE_TTS", "YOUTUBE"]],
    [/^\d{5,16}:[\w-]{30}/, ["TELEGRAM_BOT"]],
    [/^(github_pat_|gh[a-z]_)/, ["GITHUB"]],
    [/^(ntn|secret)_/, ["NOTION"]],
    [/^apify_api_/, ["APIFY"]],
    [/^sb_(secret|publishable)_/, ["SUPABASE"]],
    [/^rediss?:\/\//, ["REDIS"]],
    [/^https:\/\/([a-z]+\.)?discord(app)?\.com\/api\/(v\d+\/)?webhooks\//, ["DISCORD_WEBHOOK"]],
    [/^https:\/\/hooks\.slack\.com\//, ["SLACK_WEBHOOK"]],
];

/** The services a pasted key could belong to, told from how it starts. Empty when it isn't one we know. */
export function typesOfSecret(pasted: string): CredentialType[] {
    const secret = pasted.trim();
    // Some providers hand it out inside a command, like psql 'postgresql://…'.
    if (/(^|[\s'"=])postgres(ql)?:\/\/[^\s@]+@/i.test(secret)) return ["VECTOR_DB"];
    if (secret.length < 20 || /\s/.test(secret)) return [];
    return STARTS.find(([start]) => start.test(secret))?.[1] ?? [];
}

/** The services that can be asked, for free, whether a saved key still works. */
export const canCheck = (type: CredentialType) =>
    !isWebhookCredential(type) && !["NVIDIA", "CLOUDFLARE", "LINKEDIN_APP"].includes(type);

/** What a pasted secret is called in a sentence: a webhook, a token, a connection or a key. */
export const secretWord = (type: CredentialType) =>
    isWebhookCredential(type) ? "webhook" : type === "REDIS" || type === "VECTOR_DB" ? "connection" : /token/i.test(CREDENTIAL_TYPES[type].kind) ? "token" : "key";

/** What a credential's secret is, said inside a sentence: "API key", "webhook URL". Capitals that stand for something stay. */
export const nounOf = (kind: string) => kind.split(" ").map((word) => word === word.toUpperCase() ? word : word.toLowerCase()).join(" ");

/** What is stored next to the secret, unencrypted, so lists can tell credentials apart. */
export type CredentialDetails = {
    /** API keys: the start and end of the key, like "gsk_…9aZx". */
    hint?: string;
    /** Meta apps: the App ID (public: it is in every Facebook Login link) and the app's name.
     *  LinkedIn apps: the Client ID, public for the same reason. */
    appId?: string;
    appName?: string;
    /** Meta apps that use Facebook Login for Business pick permissions with a configuration. */
    configId?: string;
    /** Cloudflare: which account the token belongs to. Not secret; it is part of every API address. */
    accountId?: string;
    /** Telegram: the bot's @username, which anyone can look up. */
    username?: string;
    /** WhatsApp: the ID of the business phone number messages are sent from. An ID, not the number: it is in every API address. */
    phoneNumberId?: string;
    /** WhatsApp: that number as Meta shows it ("+1 555 025 3483"), and the name it is registered under. Both are public on WhatsApp. */
    phone?: string;
    verifiedName?: string;
    /** Supabase: the project's address (https://<ref>.supabase.co). Not secret: it is in every link to the project's API. */
    projectUrl?: string;
    /** Supabase: which kind of key was saved ("service_role", "anon", "secret", "publishable"), read from the key when it was saved. */
    keyRole?: string;
    /** Twilio: the account's SID (AC…). Not secret: it is in every address of Twilio's API. */
    accountSid?: string;
    /** Twilio: what texts are sent from: a phone number, a Messaging Service ID (MG…) or a sender name. Not secret. */
    sender?: string;
    /** Twilio: the account's name and its kind ("Trial" or "Full"), read from Twilio when the credential was saved.
     *  Notion: the workspace's name, read from Notion the same way. */
    accountName?: string;
    accountType?: string;
};

export const readDetails = (value: unknown): CredentialDetails => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    const details: CredentialDetails = {};
    for (const key of ["hint", "appId", "appName", "configId", "accountId", "username", "phoneNumberId", "phone", "verifiedName", "projectUrl", "keyRole", "accountSid", "sender", "accountName", "accountType"] as const) {
        const field = (value as Record<string, unknown>)[key];
        if (typeof field === "string" && field) details[key] = field;
    }
    return details;
};

/** Enough of a key to recognise it, never enough to use it. */
export const maskKey = (key: string) => {
    const prefix = key.match(/^(sk-ant-|sk-or-v1-|sk-proj-|sk-|sb_secret_|sb_publishable_|gsk_|nvapi-|apify_api_|AIza)/)?.[0] ?? key.slice(0, 3);
    return key.length >= prefix.length + 12 ? `${prefix}…${key.slice(-4)}` : "…";
};

/** What to show of a saved Redis connection URL: where it points, never the password. */
const maskRedis = (url: string) => {
    const parsed = parseRedisUrl(url);
    return parsed.ok ? maskRedisUrl(parsed.target) : "…";
};

/** The same for a Postgres database. */
const maskPostgres = (url: string) => {
    const parsed = parsePostgresUrl(url);
    return parsed.ok ? maskPostgresUrl(parsed.target) : "…";
};

/** What to show of a saved secret: the start and end of a key, or a webhook's host and last letters. */
export const hintFor = (type: CredentialType, secret: string) =>
    isWebhookType(type) ? maskWebhook(secret)
        : type === "TELEGRAM_BOT" ? maskTelegramToken(secret)
            : type === "REDIS" ? maskRedis(secret)
                : type === "VECTOR_DB" ? maskPostgres(secret)
                    : type === "TWILIO" ? maskTwilioToken(secret)
                        : type === "GITHUB" ? maskGithubToken(secret)
                            : type === "NOTION" ? maskNotionToken(secret)
                                : maskKey(secret);

/** A Supabase project's ref, the start of its address: "abcdefghijklmnopqrst". */
const projectRef = (projectUrl: string) => projectUrl.replace(/^https:\/\//, "").split(".")[0];

/** The short line that identifies a credential in lists and pickers. */
export const describeCredential = (type: CredentialType, details: CredentialDetails) =>
    type === "META_APP"
        ? [details.appName, details.appId && `App ${details.appId}`].filter(Boolean).join(" · ")
        : type === "LINKEDIN_APP"
            ? details.appId ? `Client ID ${details.appId}` : ""
            : type === "TELEGRAM_BOT" || type === "GITHUB"
                ? [details.username && `@${details.username}`, details.hint].filter(Boolean).join(" · ")
                : type === "WHATSAPP"
                    ? [details.phone ?? details.verifiedName, details.hint].filter(Boolean).join(" · ")
                    : type === "SUPABASE"
                        ? [details.projectUrl && projectRef(details.projectUrl), details.hint].filter(Boolean).join(" · ")
                        : type === "TWILIO"
                            ? [details.sender && shortSender(details.sender), details.hint].filter(Boolean).join(" · ")
                            : type === "NOTION"
                                ? [details.accountName, details.hint].filter(Boolean).join(" · ")
                                : details.hint ?? "";

/** LinkedIn Client IDs are short runs of letters and numbers. */
export const LINKEDIN_CLIENT_ID_PATTERN = /^[A-Za-z0-9_-]{8,40}$/;

export const CLOUDFLARE_ACCOUNT_ID_PATTERN = /^[0-9a-f]{32}$/i;

/* Meta app fields. App IDs are numbers; App Secrets have been 32 hex characters for years. */
export const META_APP_ID_PATTERN = /^\d{5,25}$/;
export const META_SECRET_PATTERN = /^[0-9a-f]{32}$/i;
export const META_CONFIG_ID_PATTERN = /^\d{5,25}$/;
