import "server-only"
import { fromBase64 } from "../lib/pcm"
import type { ServiceId } from "../services"
import { call, emptyAnswer, type Fetcher } from "./failure"

export type SpeakRequest = {
  key: string
  text: string
  model: string
  voice: string
  /** 1 is normal. */
  speed: number
}

export type Spoken = { audio: Uint8Array<ArrayBuffer>; type: string }

type Speaker = (request: SpeakRequest, fetcher?: Fetcher) => Promise<Spoken>

const json = (key: string, header: string, body: unknown): RequestInit => ({
  method: "POST",
  headers: { [header]: key, "Content-Type": "application/json" },
  body: JSON.stringify(body),
})

type Content = { type?: string; data?: string }
type Interaction = { steps?: { type?: string; content?: Content[] }[] }

/** Reads the text word for word, in the voice and manner asked for. */
const gemini: Speaker = async ({ key, text, model, voice }, fetcher) => {
  const response = await call(
    "Gemini",
    "https://generativelanguage.googleapis.com/v1beta/interactions",
    json(key, "x-goog-api-key", {
      model,
      input: [
        {
          type: "user_input",
          content: [
            {
              type: "text",
              text,
              annotations: [
                { type: "speech_metadata", style: "friendly and natural" },
              ],
            },
          ],
        },
      ],
      response_format: { type: "audio" },
      generation_config: { speech_config: [{ voice }] },
      // Nothing here needs Google to keep a copy.
      store: false,
    }),
    fetcher
  )
  const answer = (await response.json().catch(() => null)) as Interaction | null
  const audio = answer?.steps
    ?.filter((step) => step.type === "model_output")
    .flatMap((step) => step.content ?? [])
    .filter((part) => part.type === "audio" && part.data)
    .at(-1)?.data
  if (!audio) throw emptyAnswer("Gemini")
  return { audio: fromBase64(audio), type: "audio/wav" }
}

const groq: Speaker = async ({ key, text, model, voice, speed }, fetcher) => {
  const response = await call(
    "Groq",
    "https://api.groq.com/openai/v1/audio/speech",
    json(`Bearer ${key}`, "Authorization", {
      model,
      input: text,
      voice,
      response_format: "wav",
      ...(speed === 1 ? {} : { speed }),
    }),
    fetcher
  )
  return {
    audio: new Uint8Array(await response.arrayBuffer()),
    type: "audio/wav",
  }
}

const google: Speaker = async ({ key, text, voice, speed }, fetcher) => {
  const response = await call(
    "Google Text-to-Speech",
    "https://texttospeech.googleapis.com/v1/text:synthesize",
    json(key, "X-Goog-Api-Key", {
      input: { text },
      // A voice belongs to a language, which its name starts with: "en-US-Chirp3-HD-Aoede".
      voice: {
        name: voice,
        languageCode: voice.split("-").slice(0, 2).join("-"),
      },
      audioConfig: {
        audioEncoding: "MP3",
        ...(speed === 1 ? {} : { speakingRate: speed }),
      },
    }),
    fetcher
  )
  const { audioContent } = (await response.json().catch(() => ({}))) as {
    audioContent?: string
  }
  if (!audioContent) throw emptyAnswer("Google Text-to-Speech")
  return { audio: fromBase64(audioContent), type: "audio/mpeg" }
}

const elevenlabs: Speaker = async (
  { key, text, model, voice, speed },
  fetcher
) => {
  const response = await call(
    "ElevenLabs",
    `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice)}?output_format=mp3_44100_128`,
    json(key, "xi-api-key", {
      text,
      model_id: model,
      // Its own limits: a little slower or faster than normal.
      ...(speed === 1
        ? {}
        : { voice_settings: { speed: Math.min(1.2, Math.max(0.7, speed)) } }),
    }),
    fetcher
  )
  return {
    audio: new Uint8Array(await response.arrayBuffer()),
    type: "audio/mpeg",
  }
}

export const SPEAKERS: Partial<Record<ServiceId, Speaker>> = {
  gemini,
  groq,
  google,
  elevenlabs,
}
