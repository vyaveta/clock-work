/** What the app knows about YouTube links and keys. No network here, so the browser can use it too. */

export const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/

/** A Google Cloud API key. The newer keys Google AI Studio makes for Gemini (AQ.…) are refused by YouTube. */
export const YOUTUBE_KEY_PATTERN = /^AIza[\w-]{35}$/

/** The video a YouTube link points to, or null when it is not such a link. */
export function parseVideoId(link: string): string | null {
  let url: URL
  try {
    url = new URL(link.trim().replace(/^(?!https?:\/\/)/i, "https://"))
  } catch {
    return null
  }
  const host = url.hostname.toLowerCase().replace(/^(www|m|music)\./, "")
  let id: string | null | undefined
  if (host === "youtu.be") id = url.pathname.split("/")[1]
  else if (host === "youtube.com" || host === "youtube-nocookie.com")
    id =
      url.pathname === "/watch"
        ? url.searchParams.get("v")
        : /^\/(?:embed|shorts|live|v)\/([^/]+)/.exec(url.pathname)?.[1]
  return id && YOUTUBE_ID.test(id) ? id : null
}

export const watchUrl = (videoId: string, at = 0) =>
  `https://www.youtube.com/watch?v=${videoId}${at >= 1 ? `&t=${Math.floor(at)}s` : ""}`

export const thumbnailUrl = (videoId: string) =>
  `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`

export const searchPageUrl = (query: string) =>
  `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`

/** A length as the YouTube API writes it ("PT1H2M3S"), in seconds. */
export function parseIsoDuration(value: string): number {
  const found = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(
    value
  )
  if (!found) return 0
  const [days, hours, minutes, seconds] = found
    .slice(1)
    .map((part) => Number(part ?? 0))
  return days * 86_400 + hours * 3600 + minutes * 60 + seconds
}
