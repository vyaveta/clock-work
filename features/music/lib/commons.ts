/**
 * Search of the music on Wikimedia Commons, asked from the browser. Free, no key, and every file there states its
 * licence.
 */
import { commonsPage, type Track } from "./track"

/** Shorter than this is a sound effect or a pronunciation, not something to listen to. */
const MIN_SECONDS = 45
const MAX_RESULTS = 25
const BUSY = "Wikimedia's search is busy right now. Try again in a moment."

export function commonsSearchUrl(query: string) {
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    // Lets a browser on another site read the answer.
    origin: "*",
    generator: "search",
    gsrnamespace: "6",
    gsrlimit: "40",
    gsrsearch: `filetype:audio ${query}`,
    prop: "videoinfo",
    viprop: "url|mime|size|extmetadata|derivatives",
    viextmetadatafilter: "LicenseShortName|LicenseUrl|Artist",
  })
  return `https://commons.wikimedia.org/w/api.php?${params}`
}

type Page = {
  title?: string
  index?: number
  videoinfo?: {
    duration?: number
    url?: string
    mime?: string
    extmetadata?: Record<string, { value?: unknown } | undefined>
    derivatives?: { src?: string; type?: string }[]
  }[]
}

const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#039;": "'",
  "&#39;": "'",
  "&nbsp;": " ",
}

/** The plain words of a field that may hold HTML. */
const plain = (value: unknown) =>
  String(value ?? "")
    .replace(/<[^>]*>/g, "")
    .replace(/&[a-z#0-9]+;/gi, (entity) => ENTITIES[entity] ?? entity)
    .replace(/\s+/g, " ")
    .trim()

function track(page: Page): Track[] {
  const info = page.videoinfo?.[0]
  const file = page.title ?? ""
  if (!info || !file || (info.duration ?? 0) < MIN_SECONDS) return []
  // Most uploads are OGG or FLAC, which not every browser plays; Commons makes an MP3 of each.
  const mp3 =
    info.derivatives?.find((item) => item.type?.startsWith("audio/mpeg"))
      ?.src ?? (info.mime === "audio/mpeg" ? info.url : undefined)
  const license = plain(info.extmetadata?.LicenseShortName?.value)
  if (!mp3?.startsWith("https://upload.wikimedia.org/") || !license) return []
  const licenseUrl = String(info.extmetadata?.LicenseUrl?.value ?? "")
  return [
    {
      id: file.replace(/^File:/, ""),
      title: file
        .replace(/^File:/, "")
        .replace(/\.[a-z0-9]+$/i, "")
        .replace(/ \(ISRC [A-Z0-9]+\)$/, ""),
      artist:
        plain(info.extmetadata?.Artist?.value).slice(0, 80) || "Unknown artist",
      seconds: Math.round(info.duration ?? 0),
      license,
      licenseUrl: /^https?:\/\//.test(licenseUrl)
        ? licenseUrl.replace(/^http:/, "https:")
        : "",
      url: mp3.split("?")[0],
      page: commonsPage(file),
    },
  ]
}

/** The tracks in an answer to `commonsSearchUrl`, best match first. */
export function commonsTracks(response: unknown): Track[] {
  const data = response as {
    error?: { code?: string }
    query?: { pages?: Page[] }
  }
  if (data.error)
    throw new Error(
      data.error.code === "cirrussearch-too-busy-error"
        ? BUSY
        : "The search did not work. Try other words."
    )
  return [...(data.query?.pages ?? [])]
    .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
    .flatMap(track)
    .slice(0, MAX_RESULTS)
}

export async function searchCommons(query: string, signal?: AbortSignal) {
  const response = await fetch(commonsSearchUrl(query), { signal })
  if (!response.ok) throw new Error(BUSY)
  return commonsTracks(await response.json())
}
