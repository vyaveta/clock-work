import { createAnthropic } from "@ai-sdk/anthropic"
import { createOpenAI } from "@ai-sdk/openai"
import type { generateText } from "ai"
import type { AiProvider } from "./providers"

/** How each of these services is called, shared by the AI steps and the learning campaign. */

/**
 * The AI SDK reads errors as {error:{message}}. Cloudflare sends {errors:[{message}]}, and NVIDIA
 * sends {detail} or a line of plain text.
 */
const readableErrors: typeof fetch = async (input, init) => {
  const response = await fetch(input, init)
  if (response.ok) return response
  const body = (await response.text()).trim()
  let message = ""
  try {
    const parsed = JSON.parse(body)
    const detail = Array.isArray(parsed?.detail)
      ? parsed.detail[0]?.msg
      : parsed?.detail
    message =
      parsed?.error?.message ??
      parsed?.errors?.[0]?.message ??
      detail ??
      parsed?.message ??
      parsed?.title ??
      ""
  } catch {
    // Not JSON. A short line of text is the reason; a web page is not.
    if (body.length <= 200 && !body.startsWith("<")) message = body
  }
  return Response.json(
    {
      error: { message: message || `The request failed (${response.status}).` },
    },
    {
      status: response.status,
      headers: response.headers.has("retry-after")
        ? { "retry-after": response.headers.get("retry-after")! }
        : {},
    }
  )
}

/** Claude models that can hand a declined request to another Claude model by themselves. */
const CLAUDE_WITH_FALLBACKS =
  /^claude-(opus-5(-5)?|sonnet-5-5|fable-5-[12])(-\d{8})?$/

/** The model to call, with any setting only its service has. */
export function modelCall(
  provider: AiProvider,
  baseURL: string,
  apiKey: string,
  model: string
): Pick<Parameters<typeof generateText>[0], "model" | "providerOptions"> {
  if (provider.id === "anthropic") {
    return {
      model: createAnthropic({ baseURL, apiKey })(model),
      ...(CLAUDE_WITH_FALLBACKS.test(model)
        ? { providerOptions: { anthropic: { fallbacks: "default" } } }
        : {}),
    }
  }
  // OpenAI's Responses API, asking OpenAI not to keep the prompt and answer.
  if (provider.id === "openai")
    return {
      model: createOpenAI({ baseURL, apiKey })(model),
      providerOptions: { openai: { store: false } },
    }
  // The rest speak OpenAI's older chat format.
  return {
    model: createOpenAI({
      name: provider.id,
      baseURL,
      apiKey,
      fetch: readableErrors,
    }).chat(model),
  }
}
