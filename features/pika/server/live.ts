import "server-only"
import { fail } from "../lib/chain"
import { serviceFor } from "../services"
import { call, type Fetcher } from "./failure"

const VOICES = serviceFor("live", "gemini")!.voices as { id: string }[]

/** The voice someone picked, or the usual one where that is gone. */
export const liveVoice = (picked: string | null) =>
  VOICES.find((voice) => voice.id === picked)?.id ?? VOICES[0].id

const MINUTE = 60_000
/** Google allows up to 30 minutes on one token. */
const LONGEST = 30 * MINUTE

export type LiveRequest = {
  key: string
  model: string
  voice: string
  /** Who it is, and what it can do: see prompt.ts. */
  instructions: string
  functions: object[]
}

/**
 * Opens the door to one live conversation: a token that works once, for half an hour, and only for the setup given
 * here. The browser connects with it, so the key itself never leaves the server.
 */
export async function openLive(
  { key, model, voice, instructions, functions }: LiveRequest,
  fetcher?: Fetcher,
  now = Date.now()
): Promise<{ token: string; model: string }> {
  const path = `models/${model}`
  const response = await call(
    "Gemini Live",
    "https://generativelanguage.googleapis.com/v1beta/auth_tokens",
    {
      method: "POST",
      headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
      body: JSON.stringify({
        uses: 1,
        expireTime: new Date(now + LONGEST).toISOString(),
        newSessionExpireTime: new Date(now + 2 * MINUTE).toISOString(),
        bidiGenerateContentSetup: {
          model: path,
          generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } },
            },
          },
          systemInstruction: { parts: [{ text: instructions }] },
          tools: [{ functionDeclarations: functions }],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
        },
      }),
      timeoutMs: 15_000,
    },
    fetcher
  )
  const { name } = (await response.json().catch(() => ({}))) as {
    name?: string
  }
  if (!name) throw fail("busy", "Gemini Live could not start a conversation.")
  return { token: name, model: path }
}
