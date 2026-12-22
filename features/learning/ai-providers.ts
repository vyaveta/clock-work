import type { CredentialType } from "@/lib/generated/prisma/enums"
import type { ProviderId } from "./types"

/** The AI services a learning plan can use: the same ones the workflow steps offer. */
export type LearningProvider = {
  /** Also the model list route: /api/<id>/models. */
  id: ProviderId
  label: string
  credentialType: CredentialType
  /** The app has its own key for it, so a saved one is optional. */
  serverKey: boolean
  /** The model list can only be read with a saved key. */
  listNeedsCredential: boolean
  /** Takes a JSON schema for its answers; the others get the shape described in the prompt. */
  structured: boolean
  /** The most output asked for in one call. */
  maxOutput: number
  /** Billed per use to the person's own account. */
  paid: boolean
  /** What it costs, shown under the picker. */
  note: string
}

export const LEARNING_AI: Record<ProviderId, LearningProvider> = {
  gemini: {
    id: "gemini",
    label: "Gemini",
    credentialType: "GEMINI",
    serverKey: true,
    listNeedsCredential: false,
    structured: true,
    maxOutput: 8192,
    paid: false,
    note: "Has a free tier.",
  },
  groq: {
    id: "groq",
    label: "Groq",
    credentialType: "GROQ",
    serverKey: true,
    listNeedsCredential: false,
    structured: true,
    // Groq's free tier allows about 8,000 tokens a minute, and a request's output counts toward it.
    maxOutput: 6000,
    paid: false,
    note: "Has a free tier. Small models may struggle with long roadmaps.",
  },
  openrouter: {
    id: "openrouter",
    label: "OpenRouter",
    credentialType: "OPENROUTER",
    serverKey: false,
    listNeedsCredential: false,
    structured: false,
    maxOutput: 8000,
    paid: false,
    note: "Free models only, with daily request limits.",
  },
  nvidia: {
    id: "nvidia",
    label: "NVIDIA",
    credentialType: "NVIDIA",
    serverKey: false,
    listNeedsCredential: false,
    structured: false,
    maxOutput: 4096,
    paid: false,
    note: "Free for testing, under NVIDIA's terms.",
  },
  cloudflare: {
    id: "cloudflare",
    label: "Cloudflare AI",
    credentialType: "CLOUDFLARE",
    serverKey: false,
    listNeedsCredential: true,
    structured: false,
    maxOutput: 4096,
    paid: false,
    note: "Free daily allowance.",
  },
  openai: {
    id: "openai",
    label: "OpenAI",
    credentialType: "OPENAI",
    serverKey: false,
    listNeedsCredential: true,
    structured: true,
    maxOutput: 16000,
    paid: true,
    note: "Paid: every request is billed to your OpenAI account.",
  },
  anthropic: {
    id: "anthropic",
    label: "Anthropic",
    credentialType: "ANTHROPIC",
    serverKey: false,
    listNeedsCredential: true,
    structured: true,
    // Thinking counts against it.
    maxOutput: 16000,
    paid: true,
    note: "Paid: every request is billed to your Anthropic account.",
  },
}

export const PROVIDER_IDS = Object.keys(LEARNING_AI) as [
  ProviderId,
  ...ProviderId[],
]

/** Model ids as the services write them: "llama-3.3-70b", "qwen/qwen3:free", "@cf/meta/llama-3.3". */
export const MODEL_ID = /^[\w@][\w.@:/+-]{0,159}$/

/** The model picked first: a capable, cheap or free one of the list, else its first. */
export function defaultModel(
  provider: ProviderId,
  models: { id: string; freeTier?: boolean }[]
): string {
  const preferred: Record<ProviderId, RegExp[]> = {
    // Lite first: a request gets 60 seconds, and the full Flash model kept running past that on the free tier.
    gemini: [/^gemini-3\.1-flash-lite$/, /^gemini-3\.5-flash-lite$/, /flash$/],
    groq: [/gpt-oss-120b/, /llama.*70b/],
    openrouter: [/^openrouter\/free$/],
    nvidia: [/gpt-oss-120b/, /llama-3\.3-70b/, /nemotron/],
    cloudflare: [/llama-3\.3-70b/, /gpt-oss-120b/],
    openai: [/^gpt-5[.\d]*-mini$/, /mini$/],
    anthropic: [/sonnet/, /haiku/],
  }
  // A Gemini key's list holds paid models too: start with the free ones.
  const free = models.filter((model) => model.freeTier)
  const pool = free.length ? free : models
  for (const pattern of preferred[provider]) {
    const found = pool.find((model) => pattern.test(model.id))
    if (found) return found.id
  }
  return pool[0]?.id ?? ""
}
