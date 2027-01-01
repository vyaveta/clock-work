/**
 * Recording a voice message. The same sound is kept twice: small, to be played again in the chat, and as a WAV, which
 * is what every service that turns speech into text can read.
 */
import { openMic, type Mic } from "@/features/pika/client/mic"
import {
  loudness,
  Resampler,
  toBase64,
  toPcm16,
  toWav,
} from "@/features/pika/lib/pcm"
import { waveOf } from "../lib/wave"
import { LIMITS } from "../options"
import type { VoiceUpload } from "./api"

export type Recorded = {
  wav: Uint8Array<ArrayBuffer>
  /** Null when this browser can't make a small one. The words are still there then. */
  voice: VoiceUpload | null
  seconds: number
  wave: number[]
}

/** Every browser can play the first. The others are for those that can't record it. */
const KINDS = [
  "audio/mp4;codecs=mp4a.40.2",
  "audio/webm;codecs=opus",
  "audio/ogg;codecs=opus",
]
/** Enough for speech: two minutes are less than half a megabyte. */
const BITS = 32_000

const kindHere = () =>
  typeof MediaRecorder === "undefined"
    ? undefined
    : KINDS.find((kind) => MediaRecorder.isTypeSupported(kind))

export class Recording {
  private readonly pcm: Int16Array[] = []
  private readonly levels: number[] = []
  private readonly parts: Blob[] = []
  private resampler: Resampler | null = null
  private samples = 0
  private rate = 1
  private mic: Mic | null = null
  private recorder: MediaRecorder | null = null

  private constructor(private readonly onSound: (level: number) => void) {}

  /** Asks for the microphone, which can take as long as the person thinks about it. */
  static async start(onSound: (level: number) => void = () => {}) {
    const recording = new Recording(onSound)
    recording.mic = await openMic((samples, rate) =>
      recording.hear(samples, rate)
    )
    const mimeType = kindHere()
    if (mimeType)
      try {
        const recorder = new MediaRecorder(recording.mic.stream, {
          mimeType,
          audioBitsPerSecond: BITS,
        })
        recorder.ondataavailable = ({ data }) => {
          if (data.size) recording.parts.push(data)
        }
        recorder.start()
        recording.recorder = recorder
      } catch {
        // Without it there is nothing to play again, and everything else works.
      }
    return recording
  }

  get seconds() {
    return this.samples / this.rate
  }
  /** It goes on by itself until someone ends it, but not longer than this. */
  get isFull() {
    return this.seconds >= LIMITS.seconds
  }

  private hear(samples: Float32Array, rate: number) {
    if (this.isFull) return
    this.rate = rate
    this.samples += samples.length
    this.resampler ??= new Resampler(rate)
    this.pcm.push(toPcm16(this.resampler.push(samples)))
    const level = loudness(samples)
    this.levels.push(level)
    this.onSound(level)
  }

  private async close() {
    const { recorder } = this
    if (recorder && recorder.state !== "inactive")
      await new Promise<void>((resolve) => {
        recorder.onstop = () => resolve()
        recorder.onerror = () => resolve()
        recorder.stop()
      })
    this.mic?.close()
    this.mic = null
  }

  async finish(): Promise<Recorded> {
    await this.close()
    const { seconds } = this
    const wave = waveOf(this.levels)
    const small = new Blob(this.parts)
    const type = this.recorder?.mimeType || kindHere() || ""
    return {
      wav: toWav(this.pcm, Math.min(16_000, this.rate)),
      voice:
        small.size && small.size <= LIMITS.voice
          ? {
              type: type.split(";")[0],
              data: toBase64(new Uint8Array(await small.arrayBuffer())),
              seconds,
              wave,
            }
          : null,
      seconds,
      wave,
    }
  }

  cancel() {
    void this.close()
  }
}
