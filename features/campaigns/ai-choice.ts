/** Which AI writes the emails: the provider and the model, as the campaign page sends them. Pure, shared by every route that queues emails. */

export type AiProvider = "gemini" | "groq";

/** The provider and model of a request, or null when either is missing or not something we'd pass on. */
export function parseAiChoice(input: { provider?: unknown; model?: unknown }): { provider: AiProvider; model: string } | null {
    const provider = input.provider === "groq" ? "groq" : input.provider === "gemini" ? "gemini" : null;
    const model = typeof input.model === "string" && /^[a-zA-Z0-9._/-]{1,120}$/.test(input.model) ? input.model : null;
    return provider && model ? { provider, model } : null;
}
