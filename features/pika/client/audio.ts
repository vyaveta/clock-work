/** Playing sound, and how loud it is right now, which moves the orb. */

let context: AudioContext | null = null

/** One for the page. A browser only lets it make sound after a click or a key, so this is called on those too. */
export function audioContext(): AudioContext {
  context ??= new AudioContext()
  if (context.state === "suspended") void context.resume()
  return context
}

/** Plays pieces of sound one after another, without a gap. */
export class Player {
  private readonly meter: AnalyserNode
  private readonly wave: Uint8Array<ArrayBuffer>
  private readonly playing = new Set<AudioBufferSourceNode>()
  /** When the last piece ends, on the audio clock. */
  private until = 0

  constructor(private readonly audio = audioContext()) {
    this.meter = audio.createAnalyser()
    this.meter.fftSize = 512
    this.meter.connect(audio.destination)
    this.wave = new Uint8Array(this.meter.fftSize)
  }

  get busy() {
    return this.playing.size > 0
  }

  /** Resolves when it has been heard, or was stopped. */
  play(sound: AudioBuffer): Promise<void> {
    const source = this.audio.createBufferSource()
    source.buffer = sound
    source.connect(this.meter)
    // A little ahead, so the start isn't cut off.
    const start = Math.max(this.audio.currentTime + 0.03, this.until)
    this.until = start + sound.duration
    this.playing.add(source)
    return new Promise((resolve) => {
      source.onended = () => {
        this.playing.delete(source)
        source.disconnect()
        resolve()
      }
      source.start(start)
    })
  }

  /** Plays samples as they are, like those of a live conversation. */
  playSamples(samples: Float32Array<ArrayBuffer>, rate: number) {
    if (!samples.length) return Promise.resolve()
    const sound = this.audio.createBuffer(1, samples.length, rate)
    sound.copyToChannel(samples, 0)
    return this.play(sound)
  }

  stop() {
    for (const source of this.playing) source.stop()
    this.playing.clear()
    this.until = 0
  }

  /** From 0 to 1. */
  level() {
    if (!this.busy) return 0
    this.meter.getByteTimeDomainData(this.wave)
    let sum = 0
    for (const value of this.wave) sum += ((value - 128) / 128) ** 2
    return Math.sqrt(sum / this.wave.length)
  }
}

/** A file the browser can play, as sound. */
export const decode = (file: ArrayBuffer) =>
  audioContext().decodeAudioData(file)

let meter: (() => number) | null = null

/** What the orb listens to: the microphone, or Pika's own voice. */
export function setMeter(next: (() => number) | null) {
  meter = next
}
/** Null while nothing can say: the browser's own ears and voice don't. */
export const currentLevel = () => meter?.() ?? null
