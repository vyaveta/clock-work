import "server-only"
import { createGoogleGenerativeAI } from "@ai-sdk/google"
import { createGroq } from "@ai-sdk/groq"
import { generateText, Output, type LanguageModel, type ModelMessage } from "ai"
import z from "zod"
import { getCredential } from "@/features/credentials/server/get-credential-value"
import { modelCall } from "@/features/executions/components/ai-prompt/model-call"
import { GEMINI_FREE_TIER } from "@/features/executions/components/gemini/free-tier"
import {
  ANTHROPIC,
  CLOUDFLARE,
  NVIDIA,
  OPENAI,
  OPENROUTER,
  type AiProvider,
} from "@/features/executions/components/ai-prompt/providers"
import { LEARNING_AI, MODEL_ID } from "../ai-providers"
import { extractJson, fillMissing, type JsonShape } from "../lib/json"
import type { AiSettings, ProviderId } from "../types"
import { LearningError } from "./errors"

/** Longer than this and a serverless function would be cut off anyway (the routes allow 60 seconds). */
const AI_TIMEOUT_MS = 55_000

const SHARED: Partial<Record<ProviderId, AiProvider>> = {
  openrouter: OPENROUTER,
  nvidia: NVIDIA,
  cloudflare: CLOUDFLARE,
  openai: OPENAI,
  anthropic: ANTHROPIC,
}

type Call = Parameters<typeof generateText>[0]

export type Ai = {
  settings: AiSettings
  call: Pick<Call, "model" | "providerOptions" | "reasoning">
}

/** The app's own key, for the services the app has one for. */
const serverKey = (provider: ProviderId) =>
  provider === "gemini"
    ? process.env.GOOGLE_GENERATIVE_AI_API_KEY
    : provider === "groq"
      ? process.env.GROQ_API_KEY
      : undefined

/** The AI a plan asks for, checked: a saved key must be the person's own and for that service. */
export async function resolveAi(
  userId: string,
  wanted: AiSettings
): Promise<Ai> {
  const info = LEARNING_AI[wanted.provider]
  if (!info || !MODEL_ID.test(wanted.model))
    throw new LearningError("Choose an AI model first.")

  const saved = wanted.credentialId
    ? await getCredential(wanted.credentialId, userId, info.credentialType)
    : null
  if (wanted.credentialId && !saved)
    throw new LearningError(
      `That ${info.label} credential was not found. Choose another.`
    )
  const apiKey =
    saved?.value ?? (info.serverKey ? serverKey(wanted.provider) : undefined)
  if (!apiKey)
    throw new LearningError(
      info.serverKey
        ? `No ${info.label} key is set up here. Save one under Credentials and choose it.`
        : `Choose a saved ${info.label} key.`
    )

  if (wanted.provider === "gemini") {
    const model = wanted.model.replace(/^models\//, "")
    // The app's own key is for the models that cost nothing.
    if (!saved && !GEMINI_FREE_TIER.has(model))
      throw new LearningError(
        `The app's Gemini key is only for its free models. Choose one, or save your own key.`
      )
    return {
      settings: wanted,
      call: {
        model: createGoogleGenerativeAI({ apiKey })(model),
        // Flash and Pro models think a good deal by default, which is time the request may not have. Lite models
        // barely think, and "low" would only slow them down. Older models and Gemma take no such setting.
        ...(/^gemini-(2\.5|[3-9]|.*latest$)/.test(model) &&
        !model.includes("lite")
          ? { reasoning: "low" as const }
          : {}),
      },
    }
  }
  if (wanted.provider === "groq") {
    return {
      settings: wanted,
      call: {
        // Groq's package carries its own copy of the provider types, a shade newer than the one `ai` was built on.
        model: createGroq({ apiKey })(wanted.model) as unknown as LanguageModel,
        // These think before answering, and the thinking is taken out of the answer's room.
        ...(/gpt-oss/.test(wanted.model) ? { reasoning: "low" as const } : {}),
      },
    }
  }

  const provider = SHARED[wanted.provider]!
  if (provider.isFreeModel && !provider.isFreeModel(wanted.model))
    throw new LearningError(
      `"${wanted.model}" is not a free ${provider.label} model. Choose another.`
    )
  let baseURL = provider.baseURL
  if (baseURL.includes("{accountId}")) {
    const accountId = saved?.details.accountId
    if (!accountId)
      throw new LearningError(
        "That Cloudflare credential has no account ID. Open it and add one."
      )
    baseURL = baseURL.replace("{accountId}", encodeURIComponent(accountId))
  }
  return {
    settings: wanted,
    call: modelCall(provider, baseURL, apiKey, wanted.model),
  }
}

type Failure = {
  name?: string
  statusCode?: number
  message?: string
  finishReason?: string
}

/** The AI SDK wraps an error it retried in one that holds the last. */
const causeOf = (error: unknown) =>
  ((error as { lastError?: unknown } | null)?.lastError ??
    error) as Failure | null

/** What went wrong, in words a person can act on. */
function explain(error: unknown) {
  if (error instanceof LearningError) return error
  const cause = causeOf(error)
  const status = typeof cause?.statusCode === "number" ? cause.statusCode : 0
  const text = String(cause?.message ?? "").toLowerCase()
  // The text is never logged: an AI error can hold the whole request.
  console.error("A learning AI call failed", {
    name: cause?.name,
    status: cause?.statusCode,
  })
  if (cause?.name === "TimeoutError" || cause?.name === "AbortError")
    return new LearningError(
      "The AI did not answer in time. Try again, or choose a faster model.",
      504
    )
  if (
    status === 401 ||
    status === 403 ||
    /api key|api_key|unauthorized/.test(text)
  )
    return new LearningError(
      "The AI refused the key. Check the saved credential, or choose another key."
    )
  if (status === 402)
    return new LearningError(
      "The AI account has no credit left for this model. Choose another model or key."
    )
  if (status === 404)
    return new LearningError(
      "That model is not available for this key. Choose another model."
    )
  if (status === 413)
    return new LearningError(
      "That is too much for this model's limit. Choose another model or a smaller depth."
    )
  if (status === 429)
    return new LearningError(
      "The AI is busy or out of free quota. Wait a minute, or choose another model or key.",
      429
    )
  if (status === 503 || status === 529)
    return new LearningError(
      "That model is overloaded right now. Try again in a minute, or choose another model.",
      503
    )
  if (status === 400)
    return new LearningError(
      "This model could not take the request. Choose another model."
    )
  if (
    cause?.name === "AI_NoObjectGeneratedError" ||
    cause?.name === "AI_NoOutputGeneratedError"
  )
    return new LearningError(UNREADABLE, 502)
  return new LearningError(
    "The AI could not answer right now. Try again, or choose another model.",
    502
  )
}

const UNREADABLE =
  "The AI's answer could not be read. Try again, or choose another model."
const CUT_OFF =
  "The answer was cut off before it finished. Choose another model, or a smaller depth."

/** Whether it is worth asking again in plain text: the model may only be unable to take a schema. */
function mayAnswerAsText(error: unknown) {
  const cause = causeOf(error)
  if (cause?.finishReason === "length") return false
  return (
    cause?.name === "AI_NoObjectGeneratedError" ||
    cause?.name === "AI_NoOutputGeneratedError" ||
    cause?.statusCode === 400
  )
}

const outputLimit = (ai: Ai, wanted: number) =>
  Math.min(wanted, LEARNING_AI[ai.settings.provider].maxOutput)

/**
 * One AI call that must answer with an object of the given shape. Models that take a schema are given it; the others,
 * and any that refuse it, are asked for JSON in words and the answer is read from the text.
 */
export async function askForObject<S extends z.ZodType>(
  ai: Ai,
  request: {
    system: string
    prompt: string
    schema: S
    maxOutputTokens: number
  }
): Promise<z.infer<S>> {
  const deadline = Date.now() + AI_TIMEOUT_MS
  const options = {
    ...ai.call,
    maxOutputTokens: outputLimit(ai, request.maxOutputTokens),
    maxRetries: 1,
    prompt: request.prompt,
  }

  if (LEARNING_AI[ai.settings.provider].structured) {
    try {
      const { output } = await generateText({
        ...options,
        system: request.system,
        output: Output.object({ schema: request.schema }),
        abortSignal: AbortSignal.timeout(AI_TIMEOUT_MS),
      })
      return output as z.infer<S>
    } catch (error) {
      if (causeOf(error)?.finishReason === "length")
        throw new LearningError(CUT_OFF, 502)
      if (!mayAnswerAsText(error)) throw explain(error)
    }
  }

  const left = deadline - Date.now()
  if (left < 8_000) throw explain({ name: "TimeoutError" })
  const shape = z.toJSONSchema(request.schema, { io: "input" }) as JsonShape
  let answer: { text: string; finishReason: string }
  try {
    answer = await generateText({
      ...options,
      system: `${request.system}\n\nReply with only one JSON object, with no text before or after it, that follows this JSON Schema:\n${JSON.stringify(shape)}`,
      abortSignal: AbortSignal.timeout(left),
    })
  } catch (error) {
    throw explain(error)
  }
  const checked = request.schema.safeParse(
    fillMissing(shape, extractJson(answer.text))
  )
  if (!checked.success)
    throw new LearningError(
      answer.finishReason === "length" ? CUT_OFF : UNREADABLE,
      502
    )
  return checked.data as z.infer<S>
}

/** One AI call that answers in Markdown. */
export async function askForText(
  ai: Ai,
  request: { system: string; messages: ModelMessage[]; maxOutputTokens: number }
): Promise<string> {
  try {
    const { text } = await generateText({
      ...ai.call,
      system: request.system,
      messages: request.messages,
      maxOutputTokens: outputLimit(ai, request.maxOutputTokens),
      maxRetries: 1,
      abortSignal: AbortSignal.timeout(AI_TIMEOUT_MS),
    })
    const answer = text.replace(/<think>[\s\S]*?<\/think>/gi, "").trim()
    if (!answer)
      throw new LearningError(
        "The AI answered with nothing. Try again, or choose another model.",
        502
      )
    return answer
  } catch (error) {
    throw explain(error)
  }
}
