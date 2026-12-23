import "server-only"
import { fail } from "../lib/chain"
import { defaultGoogleVoice, type Service, type Voice } from "../services"
import { call, type Fetcher } from "./failure"

type ElevenVoice = {
  voice_id?: string
  name?: string
  category?: string
  labels?: Record<string, string>
}

/** The ones someone made themself work on every plan. ElevenLabs keeps its shared library for paid ones. */
const ORDER = ["generated", "cloned", "premade"]

/** The voices in the person's own ElevenLabs account, those most likely to work first. */
export async function elevenLabsVoices(
  key: string,
  fetcher?: Fetcher
): Promise<Voice[]> {
  const response = await call(
    "ElevenLabs",
    "https://api.elevenlabs.io/v2/voices?page_size=100",
    { headers: { "xi-api-key": key } },
    fetcher
  )
  const { voices } = (await response.json().catch(() => ({}))) as {
    voices?: ElevenVoice[]
  }
  const place = (voice: ElevenVoice) => {
    const at = ORDER.indexOf(voice.category ?? "")
    return at < 0 ? ORDER.length : at
  }
  return (voices ?? [])
    .filter((voice) => voice.voice_id && voice.name)
    .sort((a, b) => place(a) - place(b))
    .map((voice) => ({
      id: voice.voice_id!,
      // "Roger - Laid-Back, Casual": the rest is said beside it.
      name: voice.name!.split(" - ")[0],
      about: [
        place(voice) < 2 ? "Your own" : null,
        place(voice) === ORDER.length ? "Needs a paid plan" : null,
        voice.labels?.descriptive ?? voice.labels?.description,
        voice.labels?.accent,
        voice.labels?.gender,
      ]
        .filter(Boolean)
        .join(", ")
        .replace(/_/g, " "),
    }))
}

const KINDS: [pattern: RegExp, name: string][] = [
  [/Chirp3-HD/, "Chirp 3 HD, the most natural"],
  [/Neural2/, "Neural2"],
  [/Wavenet/, "WaveNet"],
  [/Standard/, "Standard"],
]

/** Google's voices for a language, the most natural first. Its Studio voices are left out: they cost far more. */
export async function googleVoices(
  key: string,
  language: string,
  fetcher?: Fetcher
): Promise<Voice[]> {
  const response = await call(
    "Google Text-to-Speech",
    `https://texttospeech.googleapis.com/v1/voices?languageCode=${encodeURIComponent(language)}`,
    { headers: { "X-Goog-Api-Key": key } },
    fetcher
  )
  const { voices } = (await response.json().catch(() => ({}))) as {
    voices?: { name?: string; ssmlGender?: string }[]
  }
  return KINDS.flatMap(([pattern, kind]) =>
    (voices ?? [])
      .filter((voice) => voice.name && pattern.test(voice.name))
      .map((voice) => ({
        id: voice.name!,
        name: voice.name!.split("-").at(-1)!,
        about: [
          kind,
          voice.ssmlGender === "FEMALE"
            ? "woman"
            : voice.ssmlGender === "MALE"
              ? "man"
              : null,
          voice.name!.split("-").slice(0, 2).join("-"),
        ]
          .filter(Boolean)
          .join(", "),
      }))
  ).slice(0, 120)
}

/** The usual voice of each account, so that asking for it doesn't slow every sentence down. */
const usual = new Map<string, { voice: string; until: number }>()
const KEEP_MS = 10 * 60_000

/** The voice for someone who hasn't picked one. */
export async function usualVoice(
  service: Service,
  key: string,
  credentialId: string,
  language: string
): Promise<string> {
  if (service.id === "google") return defaultGoogleVoice(language)
  if (Array.isArray(service.voices)) return service.voices[0].id
  const kept = usual.get(credentialId)
  if (kept && kept.until > Date.now()) return kept.voice
  const [first] = await elevenLabsVoices(key)
  if (!first)
    throw fail(
      "setup",
      "This ElevenLabs account has no voice yet. Make one there with Voice Design, which is free, then pick it here."
    )
  if (usual.size > 500) usual.clear()
  usual.set(credentialId, { voice: first.id, until: Date.now() + KEEP_MS })
  return first.id
}
