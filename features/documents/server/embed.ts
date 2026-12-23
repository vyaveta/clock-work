import "server-only"
import { fail } from "@/features/pika/lib/chain"
import { call, emptyAnswer, type Fetcher } from "@/features/pika/server/failure"

/**
 * Turning text into the numbers that say what it is about ("embeddings"), so that a passage is also found when it
 * uses other words than the question. The service does that on the person's own key, and both have a free tier.
 */

export type EmbedderId = "gemini" | "cloudflare"

export type EmbedderKey = {
  value: string
  /** Cloudflare's, which is part of its address. */
  accountId?: string
}

export type EmbedderInfo = {
  id: EmbedderId
  name: string
  credential: "GEMINI" | "CLOUDFLARE"
  /** Kept with each file. Another model, or another size, makes numbers that can't be compared with these. */
  mark: string
  /** Passages in one request. */
  batch: number
}

const GEMINI_MODEL = "gemini-embedding-2"
/** As good as its longest for this, and a quarter of the space. */
const GEMINI_SIZE = 768
const CLOUDFLARE_MODEL = "@cf/baai/bge-m3"

/** In the order they are used. */
export const EMBEDDERS: EmbedderInfo[] = [
  {
    id: "gemini",
    name: "Gemini",
    credential: "GEMINI",
    mark: `${GEMINI_MODEL}/${GEMINI_SIZE}`,
    // The free tier counts every passage, and allows about a hundred a minute.
    batch: 32,
  },
  {
    id: "cloudflare",
    name: "Cloudflare AI",
    credential: "CLOUDFLARE",
    mark: CLOUDFLARE_MODEL,
    batch: 40,
  },
]

export type Piece = { heading: string; content: string }

type Options = {
  timeoutMs?: number
  /** Tests only. */
  fetcher?: Fetcher
}

const isVector = (value: unknown): value is number[] =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.every((part) => typeof part === "number" && Number.isFinite(part))

/** One list of numbers for each text, in the same order. */
function checked(name: string, vectors: unknown[], count: number): number[][] {
  if (vectors.length !== count || !vectors.every(isVector))
    throw emptyAnswer(name)
  return vectors as number[][]
}

async function gemini(
  texts: string[],
  key: EmbedderKey,
  { timeoutMs, fetcher }: Options
) {
  const response = await call(
    "Gemini",
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:batchEmbedContents`,
    {
      method: "POST",
      timeoutMs,
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": key.value,
      },
      body: JSON.stringify({
        requests: texts.map((text) => ({
          model: `models/${GEMINI_MODEL}`,
          content: { parts: [{ text }] },
          outputDimensionality: GEMINI_SIZE,
        })),
      }),
    },
    fetcher
  )
  const { embeddings } = (await response.json().catch(() => ({}))) as {
    embeddings?: { values?: unknown }[]
  }
  return checked(
    "Gemini",
    (embeddings ?? []).map(({ values }) => values),
    texts.length
  )
}

async function cloudflare(
  texts: string[],
  key: EmbedderKey,
  { timeoutMs, fetcher }: Options
) {
  if (!key.accountId)
    throw fail(
      "setup",
      "The saved Cloudflare key has no account ID. Open it under Credentials and add one."
    )
  const response = await call(
    "Cloudflare AI",
    `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(key.accountId)}/ai/v1/embeddings`,
    {
      method: "POST",
      timeoutMs,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key.value}`,
      },
      body: JSON.stringify({ model: CLOUDFLARE_MODEL, input: texts }),
    },
    fetcher
  )
  const { data } = (await response.json().catch(() => ({}))) as {
    data?: { index?: number; embedding?: unknown }[]
  }
  return checked(
    "Cloudflare AI",
    [...(data ?? [])]
      .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
      .map(({ embedding }) => embedding),
    texts.length
  )
}

const SERVICES = { gemini, cloudflare }

/** The numbers for some passages of a file. */
export const embedPassages = (
  id: EmbedderId,
  key: EmbedderKey,
  title: string,
  pieces: Piece[],
  options: Options = {}
) =>
  SERVICES[id](
    pieces.map(({ heading, content }) => {
      const about = heading ? `${title}: ${heading}` : title
      // Gemini was trained to be told which is which.
      return id === "gemini"
        ? `title: ${about} | text: ${content}`
        : `${about}\n${content}`
    }),
    key,
    options
  )

/** The numbers for a question, to compare with those. */
export const embedQuestion = async (
  id: EmbedderId,
  key: EmbedderKey,
  question: string,
  options: Options = {}
) =>
  (
    await SERVICES[id](
      [
        id === "gemini"
          ? `task: question answering | query: ${question}`
          : question,
      ],
      key,
      options
    )
  )[0]
