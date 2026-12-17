import type { CredentialType } from "@/lib/generated/prisma/enums";
import { TELEGRAM_TOKEN_PATTERN, maskTelegramToken } from "@/features/chat/telegram";
import { isWebhookType, maskWebhook, type WebhookCredentialType } from "@/features/chat/webhooks";

export type CredentialCategory = "ai" | "social" | "chat" | "web";

type CredentialTypeInfo = {
    /** The service: "Groq". */
    label: string;
    /** What is saved for it: "API key", or "App ID and secret". */
    kind: string;
    logo: string | null;
    category: CredentialCategory;
    /** One line in the type picker. */
    blurb: string;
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
        blurb: "Google's Gemini models",
        usedBy: "Used by Gemini steps and job campaign emails.",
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
        blurb: "Fast open models",
        usedBy: "Used by Groq steps and job campaign emails.",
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
        blurb: "Free models from many makers",
        usedBy: "Used by OpenRouter steps.",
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
        blurb: "Workers AI, open models",
        usedBy: "Used by Cloudflare AI steps.",
        placeholder: "Paste the Workers AI token",
        getUrl: "https://dash.cloudflare.com/?to=/:account/ai/workers-ai",
        getLabel: "Cloudflare's Workers AI page",
    },
    NVIDIA: {
        label: "NVIDIA",
        kind: "API key",
        logo: null,
        category: "ai",
        blurb: "Open models, free for testing",
        usedBy: "Used by NVIDIA steps. Free for testing only, under NVIDIA's terms.",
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
        blurb: "GPT models",
        usedBy: "Used by OpenAI steps.",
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
        blurb: "Claude models",
        usedBy: "Used by Anthropic steps.",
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
        blurb: "Post to a Discord channel",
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
        blurb: "Post to a Slack channel",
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
        blurb: "Scrape websites and listings",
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
        blurb: "Message people on WhatsApp",
        usedBy: "Used by WhatsApp steps. Sent through your own WhatsApp Business account: Meta may charge it for some messages.",
        // No shape check: Meta has not promised a format for its tokens.
        placeholder: "Paste the access token from Meta",
        getUrl: "https://developers.facebook.com/apps",
        getLabel: "Meta for Developers",
    },
};

/** Picker order: the keys most steps use first. */
export const CREDENTIAL_TYPE_ORDER: CredentialType[] = ["GEMINI", "GROQ", "OPENROUTER", "CLOUDFLARE", "NVIDIA", "OPENAI", "ANTHROPIC", "META_APP", "LINKEDIN_APP", "DISCORD_WEBHOOK", "SLACK_WEBHOOK", "TELEGRAM_BOT", "WHATSAPP", "APIFY"];

/** A webhook address that a chat app made, not a key or an app. Posting through it is free. */
export const isWebhookCredential = (type: CredentialType): type is WebhookCredentialType => isWebhookType(type);

/** A developer app (an id and a secret) that accounts are connected through, not an API key. */
export const isAppCredential = (type: CredentialType) => type === "META_APP" || type === "LINKEDIN_APP";

/** "a Groq", "an OpenRouter". NVIDIA is said "en-vidia". */
export const withArticle = (label: string) => `${/^([AEIOU]|NVIDIA)/.test(label) ? "an" : "a"} ${label}`;

export const CATEGORY_LABELS: Record<CredentialCategory, string> = { ai: "AI models", social: "Social", chat: "Chat apps", web: "Web scraping" };

/** What a pasted secret is called in a sentence: a webhook, a token or a key. */
export const secretWord = (type: CredentialType) =>
    isWebhookCredential(type) ? "webhook" : /token/i.test(CREDENTIAL_TYPES[type].kind) ? "token" : "key";

/** What a credential's secret is, said inside a sentence: "API key", "webhook URL". Capitals that stand for something stay. */
export const nounOf = (kind: string) => kind.split(" ").map((word) => word === word.toUpperCase() ? word : word.toLowerCase()).join(" ");

export const isCredentialType = (value: unknown): value is CredentialType =>
    typeof value === "string" && Object.hasOwn(CREDENTIAL_TYPES, value);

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
};

export const readDetails = (value: unknown): CredentialDetails => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    const details: CredentialDetails = {};
    for (const key of ["hint", "appId", "appName", "configId", "accountId", "username", "phoneNumberId", "phone", "verifiedName"] as const) {
        const field = (value as Record<string, unknown>)[key];
        if (typeof field === "string" && field) details[key] = field;
    }
    return details;
};

/** Enough of a key to recognise it, never enough to use it. */
export const maskKey = (key: string) => {
    const prefix = key.match(/^(sk-ant-|sk-or-v1-|sk-proj-|sk-|gsk_|nvapi-|apify_api_|AIza)/)?.[0] ?? key.slice(0, 3);
    return key.length >= prefix.length + 12 ? `${prefix}…${key.slice(-4)}` : "…";
};

/** What to show of a saved secret: the start and end of a key, or a webhook's host and last letters. */
export const hintFor = (type: CredentialType, secret: string) =>
    isWebhookType(type) ? maskWebhook(secret) : type === "TELEGRAM_BOT" ? maskTelegramToken(secret) : maskKey(secret);

/** The short line that identifies a credential in lists and pickers. */
export const describeCredential = (type: CredentialType, details: CredentialDetails) =>
    type === "META_APP"
        ? [details.appName, details.appId && `App ${details.appId}`].filter(Boolean).join(" · ")
        : type === "LINKEDIN_APP"
            ? details.appId ? `Client ID ${details.appId}` : ""
            : type === "TELEGRAM_BOT"
                ? [details.username && `@${details.username}`, details.hint].filter(Boolean).join(" · ")
                : type === "WHATSAPP"
                    ? [details.phone ?? details.verifiedName, details.hint].filter(Boolean).join(" · ")
                    : details.hint ?? "";

/** LinkedIn Client IDs are short runs of letters and numbers. */
export const LINKEDIN_CLIENT_ID_PATTERN = /^[A-Za-z0-9_-]{8,40}$/;

export const CLOUDFLARE_ACCOUNT_ID_PATTERN = /^[0-9a-f]{32}$/i;

/* Meta app fields. App IDs are numbers; App Secrets have been 32 hex characters for years. */
export const META_APP_ID_PATTERN = /^\d{5,25}$/;
export const META_SECRET_PATTERN = /^[0-9a-f]{32}$/i;
export const META_CONFIG_ID_PATTERN = /^\d{5,25}$/;
