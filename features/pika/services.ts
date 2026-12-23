/**
 * The services Pika can use, by what they do. The setup page lists them in this order, and settings.ts keeps the order
 * the person chose. A service with a `credential` runs on the person's own saved key: the app has none for Pika.
 */
import type { CredentialType } from "@/lib/generated/prisma/enums"
import { LEARNING_AI, PROVIDER_IDS } from "@/features/learning/ai-providers"
import type { ProviderId } from "@/features/learning/types"

/** "live" is a whole conversation inside one service, which listens, thinks and speaks at once. */
export type Job = "think" | "listen" | "speak" | "live"
/** The jobs that have a list to fall through. */
export type ListedJob = Exclude<Job, "live">

export type ServiceId =
  | ProviderId
  | "browser"
  | "kokoro"
  | "elevenlabs"
  | "google"

export type Voice = { id: string; name: string; about: string }
export type Model = { id: string; name: string }

export type Service = {
  id: ServiceId
  name: string
  /** The saved key it runs on. Null: there is nothing to connect. */
  credential: CredentialType | null
  cost: "free" | "free tier" | "paid"
  /** One line in the list. */
  about: string
  /** What the person should know before turning it on. */
  note?: string
  /** The first is used unless another is picked. Empty for an AI: its list comes from the service. */
  models?: Model[]
  /** "account": read from the person's account. "device": whatever the browser has. */
  voices?: Voice[] | "account" | "device"
  /** Speaking: the most characters it takes at once. */
  limit?: number
  /** Speaking: asked for a sentence at a time, so the first is heard sooner. Not where requests are what runs out. */
  bySentence?: boolean
  /** Speaking: it only speaks English. */
  english?: boolean
}

const GEMINI_VOICE_LIST =
  "Kore Firm, Puck Upbeat, Zephyr Bright, Charon Informative, Leda Youthful, Aoede Breezy, Achird Friendly, Sulafat Warm, Fenrir Excitable, Orus Firm, Callirrhoe Easy-going, Autonoe Bright, Enceladus Breathy, Iapetus Clear, Umbriel Easy-going, Algieba Smooth, Despina Smooth, Erinome Clear, Algenib Gravelly, Rasalgethi Informative, Laomedeia Upbeat, Achernar Soft, Alnilam Firm, Schedar Even, Gacrux Mature, Pulcherrima Forward, Zubenelgenubi Casual, Vindemiatrix Gentle, Sadachbia Lively, Sadaltager Knowledgeable"

const GEMINI_VOICES: Voice[] = GEMINI_VOICE_LIST.split(", ").map((entry) => {
  const [name, about] = entry.split(" ")
  return { id: name, name, about }
})

const groqVoice = (name: string, about: string): Voice => ({
  id: name.toLowerCase(),
  name,
  about,
})

const kokoroVoice = (id: string, name: string, about: string): Voice => ({
  id,
  name,
  about,
})

/** Fast models that cost nothing, for people who don't pick one. The paid services have none: theirs is chosen. */
const THINK_MODELS: Partial<Record<ProviderId, Model>> = {
  gemini: { id: "gemini-3.1-flash-lite", name: "Gemini 3.1 Flash-Lite" },
  groq: { id: "openai/gpt-oss-120b", name: "GPT-OSS 120B" },
  openrouter: { id: "openrouter/free", name: "Any free model" },
  nvidia: { id: "openai/gpt-oss-120b", name: "GPT-OSS 120B" },
  cloudflare: {
    id: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
    name: "Llama 3.3 70B",
  },
}

const THINK_ABOUT: Record<ProviderId, string> = {
  gemini: "Google's models. Quick, and good at following instructions",
  groq: "Open models, answered in about a second",
  openrouter: "Free models from many makers",
  nvidia: "Open models, free for testing",
  cloudflare: "Open models, with a free allowance every day",
  openai: "GPT models",
  anthropic: "Claude models",
}

const GEMINI_NOTE =
  "Free while billing is off in the key's Google project. Google may use what you say on its free tier to improve its products."

export const SERVICES: Record<Job, Service[]> = {
  think: PROVIDER_IDS.map((id) => {
    const model = THINK_MODELS[id]
    return {
      id,
      name: LEARNING_AI[id].label,
      credential: LEARNING_AI[id].credentialType,
      cost: LEARNING_AI[id].paid ? "paid" : "free tier",
      about: THINK_ABOUT[id],
      note: LEARNING_AI[id].paid
        ? LEARNING_AI[id].note
        : id === "gemini"
          ? GEMINI_NOTE
          : undefined,
      models: model ? [model] : [],
    }
  }),

  listen: [
    {
      id: "browser",
      name: "This browser",
      credential: null,
      cost: "free",
      about: "Built into Chrome, Edge and Safari, with nothing to set up",
      note: "Your browser's maker turns the sound into text. In Chrome that is Google.",
    },
    {
      id: "groq",
      name: "Groq Whisper",
      credential: "GROQ",
      cost: "free tier",
      about: "Very accurate, in about 100 languages",
      models: [
        { id: "whisper-large-v3-turbo", name: "Whisper Large v3 Turbo" },
        { id: "whisper-large-v3", name: "Whisper Large v3" },
      ],
    },
    {
      id: "gemini",
      name: "Gemini",
      credential: "GEMINI",
      cost: "free tier",
      about: "Understands accents and mixed languages well",
      note: GEMINI_NOTE,
      models: [
        { id: "gemini-3.1-flash-lite", name: "Gemini 3.1 Flash-Lite" },
        { id: "gemini-3.5-flash-lite", name: "Gemini 3.5 Flash-Lite" },
      ],
    },
    {
      id: "elevenlabs",
      name: "ElevenLabs Scribe",
      credential: "ELEVENLABS",
      cost: "free tier",
      about: "Very accurate. Shares its monthly allowance with speaking",
      models: [{ id: "scribe_v3", name: "Scribe v3" }],
    },
  ],

  speak: [
    {
      id: "browser",
      name: "This browser",
      credential: null,
      cost: "free",
      about: "Your device's own voices. Instant, and never runs out",
      voices: "device",
      limit: 250,
      bySentence: true,
    },
    {
      id: "kokoro",
      name: "Kokoro",
      credential: null,
      cost: "free",
      about: "A natural voice that runs on this device, so it never runs out",
      note: "Downloads about 95 MB the first time, and works best on a computer.",
      english: true,
      voices: [
        kokoroVoice("af_heart", "Heart", "Warm, American"),
        kokoroVoice("af_bella", "Bella", "Lively, American"),
        kokoroVoice("af_nicole", "Nicole", "Soft, American"),
        kokoroVoice("bf_emma", "Emma", "Clear, British"),
        kokoroVoice("am_fenrir", "Fenrir", "Deep, American"),
        kokoroVoice("am_michael", "Michael", "Even, American"),
        kokoroVoice("am_puck", "Puck", "Bright, American"),
        kokoroVoice("bm_george", "George", "Calm, British"),
      ],
      limit: 300,
      bySentence: true,
    },
    {
      id: "gemini",
      name: "Gemini",
      credential: "GEMINI",
      cost: "free tier",
      about: "Expressive voices in many languages",
      note: GEMINI_NOTE,
      models: [
        { id: "gemini-3.8-flash-lite-tts", name: "Flash-Lite, quicker" },
        { id: "gemini-3.8-flash-tts", name: "Flash, more expressive" },
      ],
      voices: GEMINI_VOICES,
      limit: 1200,
    },
    {
      id: "groq",
      name: "Groq Orpheus",
      credential: "GROQ",
      cost: "free tier",
      about: "A lively voice, for about 100 short replies a day",
      english: true,
      note: "Groq may ask you to accept this voice's terms once, in its console.",
      models: [
        { id: "canopylabs/orpheus-v1-english", name: "Orpheus English" },
      ],
      voices: [
        groqVoice("Hannah", "Woman"),
        groqVoice("Autumn", "Woman"),
        groqVoice("Diana", "Woman"),
        groqVoice("Troy", "Man"),
        groqVoice("Austin", "Man"),
        groqVoice("Daniel", "Man"),
      ],
      limit: 200,
    },
    {
      id: "google",
      name: "Google Text-to-Speech",
      credential: "GOOGLE_TTS",
      cost: "free tier",
      about: "About a million free characters a month",
      note: "Google Cloud needs a billing account. Pika stops before the free characters run out, but it can only count what it speaks itself.",
      voices: "account",
      limit: 800,
      bySentence: true,
    },
    {
      id: "elevenlabs",
      name: "ElevenLabs",
      credential: "ELEVENLABS",
      cost: "free tier",
      about: "The most natural voices, for a few thousand words a month",
      models: [
        {
          id: "eleven_flash_v2_5",
          name: "Flash v2.5, quicker and lasts twice as long",
        },
        { id: "eleven_multilingual_v2", name: "Multilingual v2, richer" },
      ],
      voices: "account",
      limit: 800,
      bySentence: true,
    },
  ],

  live: [
    {
      id: "gemini",
      name: "Gemini Live",
      credential: "GEMINI",
      cost: "free tier",
      about: "Talk with Pika as you would with a person, and interrupt it",
      note: GEMINI_NOTE,
      models: [
        { id: "gemini-live-1", name: "Gemini Live 1" },
        { id: "gemini-4-live", name: "Gemini 4 Live" },
      ],
      voices: GEMINI_VOICES,
    },
  ],
}

export const serviceFor = (job: Job, id: string): Service | undefined =>
  SERVICES[job].find((service) => service.id === id)

/** A service and what it is needed for, from an address: "speak:gemini". Null when there is no such thing. */
export function readNeed(text: string | null) {
  const [job, id] = (text ?? "").split(":")
  const service = Object.hasOwn(SERVICES, job) && serviceFor(job as Job, id)
  return service ? { job: job as Job, service } : null
}

/** What Google Cloud speaks for free each month, by kind of voice, in characters. Past it, it charges. */
export function googleFreeCharacters(voice: string) {
  return /-(Wavenet|Standard)-/i.test(voice) ? 4_000_000 : 1_000_000
}

/** Pika stops here, so a miscount can't cost anything. */
export const GOOGLE_CAP = 0.9

/** Google's voice for someone who hasn't picked one: the same person in every language it speaks. */
export const defaultGoogleVoice = (language: string) =>
  `${/^[a-z]{2,3}-[A-Z]{2}$/.test(language) ? language : "en-US"}-Chirp3-HD-Aoede`
