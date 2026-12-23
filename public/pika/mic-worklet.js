/*
 * Hands the microphone's sound to the page, about 25 times a second. It runs on the browser's own audio thread, so
 * a busy page doesn't make it stutter. Used by features/pika/client/mic.ts, and documented in documentation/PIKA.md.
 */
class PikaMic extends AudioWorkletProcessor {
  constructor() {
    super()
    this.kept = new Float32Array(2048)
    this.at = 0
  }

  process([input]) {
    const sound = input[0]
    if (sound) {
      for (const sample of sound) {
        this.kept[this.at++] = sample
        if (this.at === this.kept.length) {
          this.port.postMessage(this.kept.slice())
          this.at = 0
        }
      }
    }
    return true
  }
}

registerProcessor("pika-mic", PikaMic)
