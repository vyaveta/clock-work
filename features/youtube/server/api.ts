import "server-only"
import { YOUTUBE_ID, parseIsoDuration, watchUrl } from "../config"

/**
 * The two ways the app asks YouTube about videos: oEmbed (no key: is this a video that may be embedded, and what is
 * it called) and the Data API (the person's own key: searching). The Data API is free, with a daily quota.
 */

const API = "https://www.googleapis.com/youtube/v3/"
const TIMEOUT_MS = 10_000
const RESULTS = 8

/** Said for the person. `definitive` is false when trying again later could work. */
export class YoutubeError extends Error {
  constructor(
    message: string,
    readonly definitive = true
  ) {
    super(message)
    this.name = "YoutubeError"
  }
}

const unreachable = () =>
  new YoutubeError("Could not reach YouTube. Try again.", false)

type ApiError = {
  errors?: { reason?: string }[]
  details?: { reason?: string }[]
}

function explain(status: number, error: ApiError | undefined) {
  const reasons = [...(error?.errors ?? []), ...(error?.details ?? [])]
    .map((item) => item.reason ?? "")
    .join(" ")
  if (/quotaExceeded|dailyLimitExceeded|RATE_LIMIT|rateLimit/.test(reasons))
    return new YoutubeError(
      "Today's YouTube searches are used up. They start again at midnight Pacific time.",
      false
    )
  if (/SERVICE_DISABLED|accessNotConfigured/.test(reasons))
    return new YoutubeError(
      'Turn on "YouTube Data API v3" for this key\'s project in Google Cloud, then try again.'
    )
  if (/API_KEY_SERVICE_BLOCKED/.test(reasons))
    return new YoutubeError(
      "This key is limited to other services. In Google Cloud, let it use YouTube Data API v3."
    )
  if (/API_KEY_(HTTP_REFERRER|IP_ADDRESS)_BLOCKED/.test(reasons))
    return new YoutubeError(
      "This key only works from certain places. Remove that restriction in Google Cloud: the app calls YouTube from its server."
    )
  if (
    status === 401 ||
    /API_KEY_INVALID|keyInvalid|CREDENTIALS_MISSING/.test(reasons)
  )
    return new YoutubeError(
      "YouTube refused this key. It takes a Google Cloud API key (it starts with AIza): a Gemini key does not work."
    )
  return new YoutubeError(
    "YouTube could not answer right now. Try again.",
    false
  )
}

async function call<T>(
  key: string,
  resource: "search" | "videos",
  params: Record<string, string>
): Promise<T> {
  let response: Response
  try {
    // The key goes in a header, so it never lands in a logged address.
    response = await fetch(`${API}${resource}?${new URLSearchParams(params)}`, {
      headers: { "x-goog-api-key": key },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    })
  } catch {
    throw unreachable()
  }
  const body = await response.json().catch(() => null)
  if (!response.ok || !body) throw explain(response.status, body?.error)
  return body as T
}

/** Whether a key can be used, asked with the cheapest request there is (1 unit of the daily 10,000). */
export async function checkYoutubeKey(key: string) {
  try {
    await call(key, "videos", { part: "id", id: "jNQXAC9IVRw" })
    return { ok: true as const }
  } catch (error) {
    if (!(error instanceof YoutubeError)) throw error
    return {
      ok: false as const,
      definitive: error.definitive,
      message: error.message,
    }
  }
}

export type FoundVideo = {
  videoId: string
  title: string
  channel: string
  /** Seconds. */
  duration: number
}

/** Videos for a search that may be played here. */
export async function searchVideos(
  key: string,
  query: string
): Promise<FoundVideo[]> {
  const found = await call<{ items?: { id?: { videoId?: string } }[] }>(
    key,
    "search",
    {
      part: "snippet",
      type: "video",
      videoEmbeddable: "true",
      safeSearch: "moderate",
      maxResults: String(RESULTS),
      q: query,
    }
  )
  const ids = (found.items ?? []).flatMap((item) =>
    item.id?.videoId && YOUTUBE_ID.test(item.id.videoId) ? item.id.videoId : []
  )
  if (!ids.length) return []

  // A search says nothing about length, and writes titles with HTML in them: this answers both.
  const details = await call<{
    items?: {
      id: string
      snippet: { title: string; channelTitle: string }
      contentDetails: { duration: string }
    }[]
  }>(key, "videos", { part: "snippet,contentDetails", id: ids.join(",") })
  const byId = new Map((details.items ?? []).map((item) => [item.id, item]))
  return ids.flatMap((id) => {
    const item = byId.get(id)
    const duration = parseIsoDuration(item?.contentDetails.duration ?? "")
    // A stream that is still live has no length, and nothing to carry on from.
    return item && duration
      ? {
          videoId: id,
          title: item.snippet.title,
          channel: item.snippet.channelTitle,
          duration,
        }
      : []
  })
}

/** A video's name and channel. Refuses one that does not exist or may not be embedded. */
export async function videoInfo(videoId: string) {
  let response: Response
  try {
    response = await fetch(
      `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watchUrl(videoId))}`,
      { signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" }
    )
  } catch {
    throw unreachable()
  }
  if (response.status === 401 || response.status === 403)
    throw new YoutubeError(
      "That video's owner does not let it play outside YouTube."
    )
  if (response.status === 400 || response.status === 404)
    throw new YoutubeError("YouTube has no video at that link.")
  const data = response.ok ? await response.json().catch(() => null) : null
  if (!data)
    throw new YoutubeError(
      "YouTube could not answer right now. Try again.",
      false
    )
  return {
    title: String(data.title || "YouTube video"),
    channel: String(data.author_name ?? ""),
  }
}
