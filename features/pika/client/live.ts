/**
 * A live conversation: the microphone goes to Gemini as it is heard, and its voice comes back as it is made. The
 * browser is connected to Google directly, with a token the server got for this one conversation.
 */
import { failureOf, type Failure, type Link } from "../lib/chain"
import {
  fromBase64,
  fromPcm16,
  loudness,
  Resampler,
  toBase64,
  toPcm16,
} from "../lib/pcm"
import type { View } from "../lib/prompt"
import { askForLive } from "./api"
import { Player, setMeter } from "./audio"
import { openMic, type Mic } from "./mic"

const ADDRESS =
  "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained"

/** How long both may be quiet before the microphone is turned off by itself. */
const QUIET_MS = 2 * 60_000
const START_MS = 15_000
const REPLY_RATE = 24_000

export type LiveWatch = {
  onPhase: (phase: "connecting" | "listening" | "speaking") => void
  /** Words as they are understood: a piece at a time, `done` after the last one. */
  onHeard: (words: string, done: boolean) => void
  onSaid: (words: string, done: boolean) => void
  /** Pika wants to do something. The answer tells it what came of it. */
  onCall: (name: string, input: unknown) => Promise<string>
  /** Over: why, or null when someone ended it. */
  onEnd: (failure: Failure | null) => void
}

export type LiveTalk = {
  /** Says something by typing it. */
  say: (words: string) => void
  end: () => void
}
export type LiveCall = LiveTalk & {
  /** The microphone stays open, but only silence is sent. */
  mute: (on: boolean) => void
}
/** What the server gives for one conversation. */
export type Door = { token: string; model: string }

type Call = { id?: string; name?: string; args?: unknown }
type Told = {
  setupComplete?: object
  serverContent?: {
    modelTurn?: { parts?: { inlineData?: { data?: string } }[] }
    turnComplete?: boolean
    interrupted?: boolean
    inputTranscription?: { text?: string }
    outputTranscription?: { text?: string }
  }
  toolCall?: { functionCalls?: Call[] }
  goAway?: object
}

/** What it means when Google closes the line. */
function closing(code: number, reason: string): Failure {
  if (/quota|exhausted|rate/i.test(reason))
    return {
      reason: "quota",
      message: "Gemini Live's free allowance is used up for now.",
    }
  if (code === 1008)
    return {
      reason: "refused",
      message: "Gemini Live ended the conversation.",
    }
  if (code === 1007)
    return {
      reason: "setup",
      message: "Gemini Live did not accept its settings. Try another model.",
    }
  if (code === 1011)
    return {
      reason: "busy",
      message: "Gemini Live stopped. Its allowance may be used up.",
    }
  return { reason: "busy", message: "The connection to Gemini Live was lost." }
}

/** Pika's usual conversation, about the page someone is on. */
export const talkLive = (
  link: Link,
  { view, language }: { view: View; language: string },
  watch: LiveWatch
): LiveTalk =>
  callLive((signal) => askForLive(link, view, language, signal), watch)

export function callLive(
  askForDoor: (signal: AbortSignal) => Promise<Door>,
  watch: LiveWatch,
  /** Said to Pika as soon as it is there, for a conversation it begins. */
  opener = ""
): LiveCall {
  const opening = new AbortController()
  const player = new Player()
  let socket: WebSocket | null = null
  let mic: Mic | null = null
  let level = 0
  let ready = false
  let over = false
  let muted = false
  /** When something was last said, by either. */
  let active = Date.now()

  const send = (message: object) => {
    if (socket?.readyState === WebSocket.OPEN)
      socket.send(JSON.stringify(message))
  }

  const finish = (failure: Failure | null) => {
    if (over) return
    over = true
    clearInterval(watching)
    clearTimeout(starting)
    opening.abort()
    mic?.close()
    player.stop()
    setMeter(null)
    if (socket) {
      socket.onclose = null
      socket.close()
    }
    watch.onEnd(failure)
  }

  const starting = setTimeout(
    () =>
      finish({
        reason: "busy",
        message: "Gemini Live took too long to answer.",
      }),
    START_MS
  )
  const watching = setInterval(() => {
    if (Date.now() - active > QUIET_MS)
      finish({
        reason: "refused",
        message: "I stopped listening, as it was quiet for two minutes.",
      })
  }, 5_000)

  const hear = async ({ id, name = "", args }: Call) => {
    const result = await watch
      .onCall(name, args)
      .catch(() => "That did not work.")
    if (over) return
    active = Date.now()
    send({
      toolResponse: { functionResponses: [{ id, name, response: { result } }] },
    })
  }

  const read = (told: Told) => {
    if (told.setupComplete) {
      ready = true
      clearTimeout(starting)
      watch.onPhase("listening")
      if (opener) send({ realtimeInput: { text: opener } })
    }
    const content = told.serverContent
    if (content) {
      const { inputTranscription, outputTranscription } = content
      if (inputTranscription?.text) {
        active = Date.now()
        watch.onHeard(inputTranscription.text, false)
      }
      if (content.interrupted) {
        player.stop()
        watch.onSaid("", true)
        watch.onPhase("listening")
      }
      for (const part of content.modelTurn?.parts ?? []) {
        if (!part.inlineData?.data) continue
        active = Date.now()
        watch.onPhase("speaking")
        void player
          .playSamples(fromPcm16(fromBase64(part.inlineData.data)), REPLY_RATE)
          .then(() => {
            if (!player.busy && !over) watch.onPhase("listening")
          })
      }
      if (outputTranscription?.text) {
        watch.onHeard("", true)
        watch.onSaid(outputTranscription.text, false)
      }
      if (content.turnComplete) watch.onSaid("", true)
    }
    for (const call of told.toolCall?.functionCalls ?? []) {
      watch.onHeard("", true)
      void hear(call)
    }
    if (told.goAway)
      finish({
        reason: "refused",
        message:
          "This conversation has reached its longest time. Start another to carry on.",
      })
  }

  const open = async () => {
    watch.onPhase("connecting")
    let resampler: Resampler | null = null
    // Both at once: asking for the microphone may take the person a moment.
    const [door, opened] = await Promise.all([
      askForDoor(opening.signal),
      openMic((samples, rate) => {
        level = muted ? 0 : loudness(samples)
        resampler ??= new Resampler(rate)
        const pcm = toPcm16(resampler.push(samples))
        // Silence, and not nothing: that is how it knows that a sentence is over.
        if (muted) pcm.fill(0)
        // On a slow line, sound that is late already is better left out.
        if (!ready || !socket || socket.bufferedAmount > 200_000) return
        send({
          realtimeInput: {
            audio: {
              data: toBase64(new Uint8Array(pcm.buffer)),
              mimeType: "audio/pcm;rate=16000",
            },
          },
        })
      }).then((found) => {
        mic = found
        if (over) found.close()
        return found
      }),
    ])
    if (over) return opened.close()
    setMeter(() => (player.busy ? player.level() : level))

    const line = new WebSocket(
      `${ADDRESS}?access_token=${encodeURIComponent(door.token)}`
    )
    socket = line
    line.onopen = () => send({ setup: { model: door.model } })
    // Some messages come as a file, which takes a moment to read. One at a time keeps them in order.
    let turn = Promise.resolve()
    line.onmessage = ({ data }: MessageEvent<string | Blob>) => {
      turn = turn.then(async () => {
        try {
          const text = typeof data === "string" ? data : await data.text()
          if (!over) read(JSON.parse(text) as Told)
        } catch {
          // One message that can't be read isn't the end of the conversation.
        }
      })
    }
    line.onclose = ({ code, reason }) => finish(closing(code, reason))
  }
  open().catch((error) => {
    if (!over) finish(failureOf(error))
  })

  return {
    say(words) {
      if (!ready) return
      active = Date.now()
      player.stop()
      send({ realtimeInput: { text: words } })
    },
    end: () => finish(null),
    mute(on) {
      muted = on
    },
  }
}

/** For a button that starts one where it can't work. */
export const canTalkLive = () =>
  typeof WebSocket !== "undefined" &&
  typeof AudioWorkletNode !== "undefined" &&
  Boolean(navigator.mediaDevices?.getUserMedia)
