/** Sound as numbers: from the microphone to what the services take, and back. */

/** What speech services listen at. */
export const LISTEN_RATE = 16_000

/**
 * Changes how many samples there are in a second, for sound that arrives a little at a time. Each new sample is the
 * average of the ones it stands for, which also takes out the high tones that would otherwise turn into noise.
 */
export class Resampler {
  private at = 0
  private sum = 0
  private count = 0
  private readonly step: number

  constructor(
    from: number,
    readonly to = LISTEN_RATE
  ) {
    this.step = from / to
  }

  push(samples: Float32Array): Float32Array {
    if (this.step <= 1) return samples
    const made: number[] = []
    for (const sample of samples) {
      this.sum += sample
      this.count++
      this.at++
      if (this.at >= this.step) {
        made.push(this.sum / this.count)
        this.sum = 0
        this.count = 0
        this.at -= this.step
      }
    }
    return Float32Array.from(made)
  }
}

export function toPcm16(samples: Float32Array): Int16Array {
  const pcm = new Int16Array(samples.length)
  for (let index = 0; index < samples.length; index++) {
    const value = Math.max(-1, Math.min(1, samples[index]))
    pcm[index] = value < 0 ? value * 0x8000 : value * 0x7fff
  }
  return pcm
}

/** 16-bit samples, as the services send them, for playing. */
export function fromPcm16(bytes: Uint8Array): Float32Array<ArrayBuffer> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const samples = new Float32Array(Math.floor(bytes.byteLength / 2))
  for (let index = 0; index < samples.length; index++)
    samples[index] = view.getInt16(index * 2, true) / 0x8000
  return samples
}

/** A recording as a WAV file: every service takes one. */
export function toWav(
  chunks: Int16Array[],
  rate = LISTEN_RATE
): Uint8Array<ArrayBuffer> {
  const length = chunks.reduce((total, chunk) => total + chunk.length, 0) * 2
  const buffer = new ArrayBuffer(44 + length)
  const view = new DataView(buffer)
  const write = (at: number, text: string) => {
    for (let index = 0; index < text.length; index++)
      view.setUint8(at + index, text.charCodeAt(index))
  }
  write(0, "RIFF")
  view.setUint32(4, 36 + length, true)
  write(8, "WAVEfmt ")
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, rate, true)
  view.setUint32(28, rate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  write(36, "data")
  view.setUint32(40, length, true)
  let at = 44
  for (const chunk of chunks)
    for (const sample of chunk) {
      view.setInt16(at, sample, true)
      at += 2
    }
  return new Uint8Array(buffer)
}

export function toBase64(bytes: Uint8Array): string {
  let text = ""
  // In parts: a call takes only so many arguments.
  for (let at = 0; at < bytes.length; at += 0x8000)
    text += String.fromCharCode(...bytes.subarray(at, at + 0x8000))
  return btoa(text)
}

export function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index++)
    bytes[index] = binary.charCodeAt(index)
  return bytes
}

/** How loud it is, from 0 to 1. Quiet speech is about 0.02. */
export function loudness(samples: Float32Array): number {
  if (!samples.length) return 0
  let sum = 0
  for (const sample of samples) sum += sample * sample
  return Math.sqrt(sum / samples.length)
}

export type Hearing = "waiting" | "speaking" | "done" | "nothing"

/** How far back the room is judged by. Speech always dips lower than its own words within this time. */
const ROOM_MS = 2_000
/** A voice changes more than this in that time. A fan, a hum or rain doesn't, however loud it is. */
const STEADY = 1.6

/**
 * Tells from the loudness when someone has started and stopped talking, so a recording ends by itself. The quietest
 * moment of the last two seconds is the room: speech is what stands out from that.
 */
export class Listener {
  private recent: { level: number; at: number }[] = []
  private spoken = 0
  private quiet = 0
  private total = 0
  /** Something else than one steady noise has been heard. */
  private varied = false
  state: Hearing = "waiting"

  constructor(
    private readonly limits = {
      /** This long a pause ends it. */
      pause: 1_100,
      /** Given up on when nothing is said. */
      patience: 8_000,
      longest: 45_000,
    }
  ) {}

  hear(level: number, ms: number): Hearing {
    if (this.state === "done" || this.state === "nothing") return this.state
    this.total += ms
    this.recent.push({ level, at: this.total })
    while (this.recent[0].at < this.total - ROOM_MS) this.recent.shift()
    const levels = this.recent.map((moment) => moment.level)
    const room = Math.min(...levels)
    const known = this.total >= ROOM_MS
    const steady = known && Math.max(...levels) <= room * STEADY
    if (known && !steady) this.varied = true
    // What seemed to be someone talking was the room all along.
    if (steady && !this.varied) {
      this.state = "waiting"
      this.spoken = 0
    }
    // Never so high that someone who starts at once, with no quiet before it, goes unheard.
    const loud = !steady && level > Math.min(0.05, Math.max(0.012, room * 2.8))
    this.quiet = loud ? 0 : this.quiet + ms
    if (loud) this.spoken += ms
    // A click or a cough is loud too, but short.
    else if (this.state === "waiting" && this.quiet > 400) this.spoken = 0

    if (this.state === "waiting" && this.spoken >= 160) this.state = "speaking"
    if (
      this.state === "speaking" &&
      (this.quiet >= this.limits.pause || this.total >= this.limits.longest)
    )
      this.state = "done"
    if (this.state === "waiting" && this.total >= this.limits.patience)
      this.state = "nothing"
    return this.state
  }
}
