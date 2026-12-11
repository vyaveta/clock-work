/** The AI services that share one node, dialog and executor. */
export type AiProvider = {
    /** Also the model list route: /api/<id>/models. */
    id: "openrouter" | "cloudflare" | "nvidia" | "openai" | "anthropic";
    label: string;
    credentialType: "OPENROUTER" | "CLOUDFLARE" | "NVIDIA" | "OPENAI" | "ANTHROPIC";
    /** Always set, so no environment variable can send a user's key elsewhere. "{accountId}" is filled in from the credential. */
    baseURL: string;
    /** Set where the service needs one, or where its own default is low enough to cut answers off. */
    maxOutputTokens?: number;
    /** How long one call may take, where a minute is too short. */
    timeoutMs?: number;
    defaultVariable: string;
    /** Chosen for a new step; empty means the user picks one. */
    defaultModel: string;
    /** The model list can only be loaded with the user's own credential. */
    listNeedsCredential: boolean;
    /** For services with a free allowance: the models that cost nothing. Any other is refused. */
    isFreeModel?: (id: string) => boolean;
    description: string;
    /** What running it costs, shown under the model. */
    costNote: string;
};

// Cloudflare lists these as needing Workers Paid or prepaid credits (Workers AI pricing page, December 2026).
const CLOUDFLARE_PAID_MODELS = new Set([
    "@cf/moonshotai/kimi-k2.6",
    "@cf/moonshotai/kimi-k2.7-code",
    "@cf/zai-org/glm-5.2",
    "@cf/zai-org/glm-5.3",
    "@cf/zai-org/glm-5.3-flash",
    "@cf/deepseek-ai/deepseek-v4-flash-0731",
    "@cf/deepseek-ai/deepseek-v4.1-flash-1017",
    "@cf/deepseek-ai/deepseek-v4-pro-0813",
    "@cf/thinkingmachines/inkling-2-small",
]);

export const OPENROUTER = {
    id: "openrouter",
    label: "OpenRouter",
    credentialType: "OPENROUTER",
    baseURL: "https://openrouter.ai/api/v1",
    defaultVariable: "openRouter",
    defaultModel: "openrouter/free",
    listNeedsCredential: false,
    // "openrouter/free" picks a free model itself; every other free model's id ends in ":free".
    isFreeModel: (id: string) => id === "openrouter/free" || id.endsWith(":free"),
    description: "Asks a free model on OpenRouter to write, summarize or sort text. Its answer is passed to the next steps.",
    costNote: "Only free models are offered: 20 requests a minute and 50 a day, or 1,000 a day once the account has ever bought $10 of credit.",
} satisfies AiProvider;

export const CLOUDFLARE = {
    id: "cloudflare",
    label: "Cloudflare AI",
    credentialType: "CLOUDFLARE",
    baseURL: "https://api.cloudflare.com/client/v4/accounts/{accountId}/ai/v1",
    maxOutputTokens: 2048,
    defaultVariable: "cloudflare",
    defaultModel: "",
    listNeedsCredential: true,
    isFreeModel: (id: string) => id.startsWith("@cf/") && !CLOUDFLARE_PAID_MODELS.has(id),
    description: "Asks an open model on Cloudflare Workers AI to write, summarize or sort text. Its answer is passed to the next steps.",
    costNote: "Free allowance: 10,000 neurons a day, shared by all models; bigger models use more. On a Workers Paid plan, use beyond that is billed.",
} satisfies AiProvider;

export const NVIDIA: AiProvider = {
    id: "nvidia",
    label: "NVIDIA",
    credentialType: "NVIDIA",
    baseURL: "https://integrate.api.nvidia.com/v1",
    maxOutputTokens: 2048,
    defaultVariable: "nvidia",
    // No default: NVIDIA retires models often.
    defaultModel: "",
    listNeedsCredential: false,
    description: "Asks an open model on NVIDIA's API to write, summarize or sort text. Its answer is passed to the next steps.",
    costNote: "Free for building and testing, with request limits. NVIDIA's terms need a paid licence to serve real users.",
};

export const OPENAI: AiProvider = {
    id: "openai",
    label: "OpenAI",
    credentialType: "OPENAI",
    baseURL: "https://api.openai.com/v1",
    timeoutMs: 180_000,
    defaultVariable: "openai",
    defaultModel: "",
    listNeedsCredential: true,
    description: "Asks an OpenAI model to write, summarize or sort text. Its answer is passed to the next steps.",
    costNote: "Paid: every run is billed to your OpenAI account.",
};

export const ANTHROPIC: AiProvider = {
    id: "anthropic",
    label: "Anthropic",
    credentialType: "ANTHROPIC",
    baseURL: "https://api.anthropic.com/v1",
    // Anthropic needs a limit, and thinking counts against it.
    maxOutputTokens: 16000,
    timeoutMs: 180_000,
    defaultVariable: "anthropic",
    defaultModel: "claude-opus-5-5",
    listNeedsCredential: true,
    description: "Asks Claude to write, summarize or sort text. Its answer is passed to the next steps.",
    costNote: "Paid: every run is billed to your Anthropic account. Sonnet and Haiku cost less than Opus.",
};
