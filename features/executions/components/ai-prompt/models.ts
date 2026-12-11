import { ANTHROPIC, CLOUDFLARE, NVIDIA, OPENAI, OPENROUTER } from "./providers";

export type AiModel = { id: string; displayName: string; description: string; badges: string[] };

/** A message that can be shown to the user, with the status the route should answer with. */
export class ModelListError extends Error {
    constructor(message: string, readonly status = 502) {
        super(message);
    }
}

const contextLine = (tokens: unknown) => {
    const count = Number(tokens);
    return count > 0 ? `Context window: ${count.toLocaleString("en-US")} tokens` : "";
};

type OpenRouterModel = { id?: string; name?: string; context_length?: number; architecture?: { output_modalities?: string[] } };

/** OpenRouter's list is public: no key is needed to read it. */
export async function listOpenRouterModels(): Promise<AiModel[]> {
    const response = await fetch("https://openrouter.ai/api/v1/models", { next: { revalidate: 300 } } as RequestInit);
    if (!response.ok) throw new ModelListError("Unable to load OpenRouter models");
    const { data } = (await response.json()) as { data?: OpenRouterModel[] };
    // The free router first, then by name.
    const rank = (id: string) => (id === OPENROUTER.defaultModel ? 0 : 1);
    return (data ?? [])
        .filter((model) => model.id && OPENROUTER.isFreeModel(model.id) && (model.architecture?.output_modalities?.includes("text") ?? true))
        .map((model) => ({ id: model.id!, displayName: model.name || model.id!, description: contextLine(model.context_length), badges: ["Free"] }))
        .sort((a, b) => rank(a.id) - rank(b.id) || a.displayName.localeCompare(b.displayName));
}

// NVIDIA's list has ids only, and mixes chat models with embedders, safety classifiers and the like.
const NVIDIA_NOT_CHAT = /embed|rerank|retriever|guard|safety|detector|pii|calibration|nvclip|translate|reward|parse|decider|cosmos|starcoder/i;

/** NVIDIA's list is public too. */
export async function listNvidiaModels(): Promise<AiModel[]> {
    const response = await fetch(`${NVIDIA.baseURL}/models`, { next: { revalidate: 300 } } as RequestInit);
    if (!response.ok) throw new ModelListError("Unable to load NVIDIA models");
    const { data } = (await response.json()) as { data?: { id?: string }[] };
    return [...new Set((data ?? []).map((model) => model.id ?? ""))]
        .filter((id) => id && !NVIDIA_NOT_CHAT.test(id))
        .map((id) => ({ id, displayName: id.split("/").pop()!, description: "", badges: ["Free"] }))
        .sort((a, b) => a.displayName.localeCompare(b.displayName));
}

/** Claude models this key can use, newest first as Anthropic returns them. */
export async function listAnthropicModels(apiKey: string): Promise<AiModel[]> {
    const response = await fetch(`${ANTHROPIC.baseURL}/models?limit=1000`, {
        headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
        cache: "no-store",
    });
    if (response.status === 401 || response.status === 403) throw new ModelListError("Anthropic refused this API key.", 400);
    if (!response.ok) throw new ModelListError("Unable to load Claude models");
    const { data } = (await response.json()) as { data?: { id?: string; display_name?: string; max_input_tokens?: number }[] };
    return (data ?? [])
        .filter((model) => model.id)
        .map((model) => ({ id: model.id!, displayName: model.display_name || model.id!, description: contextLine(model.max_input_tokens), badges: [] }));
}

// OpenAI's list mixes text models with ones for sound, pictures, embeddings and agents' tools.
const OPENAI_TEXT = /^(ft:)?(gpt-|o\d|chatgpt-)/;
const OPENAI_NOT_TEXT = /audio|realtime|transcribe|tts|image|embedding|moderation|search|instruct|computer|deep-research/;
const DATED = /-\d{4}-\d{2}-\d{2}$/;

/** OpenAI models this key can write with, newest first. */
export async function listOpenAiModels(apiKey: string): Promise<AiModel[]> {
    const response = await fetch(`${OPENAI.baseURL}/models`, { headers: { Authorization: `Bearer ${apiKey}` }, cache: "no-store" });
    if (response.status === 401 || response.status === 403) throw new ModelListError("OpenAI refused this API key.", 400);
    if (!response.ok) throw new ModelListError("Unable to load OpenAI models");
    const { data } = (await response.json()) as { data?: { id?: string; created?: number }[] };
    const ids = new Set((data ?? []).map((model) => model.id));
    return (data ?? [])
        .filter((model) => model.id && OPENAI_TEXT.test(model.id) && !OPENAI_NOT_TEXT.test(model.id))
        // Leave out dated copies of a model that is also listed by its plain name.
        .filter((model) => !(DATED.test(model.id!) && ids.has(model.id!.replace(DATED, ""))))
        .sort((a, b) => (b.created ?? 0) - (a.created ?? 0))
        .map((model) => ({ id: model.id!, displayName: model.id!, description: "", badges: [] }));
}

type CloudflareModel = { id?: string; name?: string; description?: string; properties?: { property_id?: string; value?: unknown }[] };

export async function listCloudflareModels(accountId: string, token: string): Promise<AiModel[]> {
    const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/models/search?task=${encodeURIComponent("Text Generation")}&per_page=100`;
    const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
    if ([400, 401, 403, 404].includes(response.status)) {
        throw new ModelListError("Cloudflare refused this credential. Check the account ID, and that the token has the Workers AI permission.");
    }
    if (!response.ok) throw new ModelListError("Unable to load Cloudflare models");
    const { result } = (await response.json()) as { result?: CloudflareModel[] };
    return (result ?? [])
        // Cloudflare's docs leave the entry's fields unspecified: take whichever one is the "@cf/..." model name.
        .map((model) => ({ model, id: [model.name, model.id].find((value) => value?.startsWith("@")) ?? "" }))
        // LoRA bases and safety classifiers are not chat models.
        .filter(({ id }) => CLOUDFLARE.isFreeModel(id) && !/lora|guard/i.test(id))
        .map(({ model, id }) => {
            const window = model.properties?.find((property) => property.property_id === "context_window")?.value;
            return {
                id,
                displayName: id.split("/").pop()!,
                description: [model.description, contextLine(window)].filter(Boolean).join(" "),
                badges: ["Text"],
            };
        })
        .sort((a, b) => a.displayName.localeCompare(b.displayName));
}
