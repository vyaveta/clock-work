import type { CredentialType } from "@/lib/generated/prisma/enums";

export type CredentialCategory = "ai" | "social";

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
};

/** Picker order: the keys most steps use first. */
export const CREDENTIAL_TYPE_ORDER: CredentialType[] = ["GEMINI", "GROQ", "OPENROUTER", "CLOUDFLARE", "NVIDIA", "OPENAI", "ANTHROPIC", "META_APP", "LINKEDIN_APP"];

/** A developer app (an id and a secret) that accounts are connected through, not an API key. */
export const isAppCredential = (type: CredentialType) => type === "META_APP" || type === "LINKEDIN_APP";

/** "a Groq", "an OpenRouter". NVIDIA is said "en-vidia". */
export const withArticle = (label: string) => `${/^([AEIOU]|NVIDIA)/.test(label) ? "an" : "a"} ${label}`;

export const CATEGORY_LABELS: Record<CredentialCategory, string> = { ai: "AI models", social: "Social" };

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
};

export const readDetails = (value: unknown): CredentialDetails => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    const details: CredentialDetails = {};
    for (const key of ["hint", "appId", "appName", "configId", "accountId"] as const) {
        const field = (value as Record<string, unknown>)[key];
        if (typeof field === "string" && field) details[key] = field;
    }
    return details;
};

/** Enough of a key to recognise it, never enough to use it. */
export const maskKey = (key: string) => {
    const prefix = key.match(/^(sk-ant-|sk-or-v1-|sk-proj-|sk-|gsk_|nvapi-|AIza)/)?.[0] ?? key.slice(0, 3);
    return key.length >= prefix.length + 12 ? `${prefix}…${key.slice(-4)}` : "…";
};

/** The short line that identifies a credential in lists and pickers. */
export const describeCredential = (type: CredentialType, details: CredentialDetails) =>
    type === "META_APP"
        ? [details.appName, details.appId && `App ${details.appId}`].filter(Boolean).join(" · ")
        : type === "LINKEDIN_APP"
            ? details.appId ? `Client ID ${details.appId}` : ""
            : details.hint ?? "";

/** LinkedIn Client IDs are short runs of letters and numbers. */
export const LINKEDIN_CLIENT_ID_PATTERN = /^[A-Za-z0-9_-]{8,40}$/;

export const CLOUDFLARE_ACCOUNT_ID_PATTERN = /^[0-9a-f]{32}$/i;

/* Meta app fields. App IDs are numbers; App Secrets have been 32 hex characters for years. */
export const META_APP_ID_PATTERN = /^\d{5,25}$/;
export const META_SECRET_PATTERN = /^[0-9a-f]{32}$/i;
export const META_CONFIG_ID_PATTERN = /^\d{5,25}$/;
