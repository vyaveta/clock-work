/** The microphone. It is only on between openMic() and close(), and the browser shows that it is. */
import { fail } from "../lib/chain"
import { audioContext } from "./audio"

export type Mic = {
  close: () => void
  /** What the microphone hears, for whoever wants to keep it as a file. */
  stream: MediaStream
}

const prepared = new WeakSet<AudioContext>()

function problemWith(error: unknown) {
  const name = (error as { name?: string } | null)?.name
  if (name === "NotAllowedError" || name === "SecurityError")
    return fail(
      "blocked",
      "Pika needs the microphone for that. Allow it from the icon beside the page's address, then try again."
    )
  if (name === "NotFoundError" || name === "OverconstrainedError")
    return fail("blocked", "No microphone was found on this device.")
  return fail(
    "blocked",
    "The microphone could not be started. Another app may be using it."
  )
}

/** Calls `onSound` about 25 times a second with what is heard. */
export async function openMic(
  onSound: (samples: Float32Array, rate: number) => void
): Promise<Mic> {
  if (
    !navigator.mediaDevices?.getUserMedia ||
    typeof AudioWorkletNode === "undefined"
  )
    throw fail(
      "blocked",
      "This browser can't use the microphone on this page. Try a current Chrome, Edge, Firefox or Safari, over https."
    )
  const audio = audioContext()
  let stream: MediaStream
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        // So that Pika doesn't hear itself, or the music.
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    })
  } catch (error) {
    throw problemWith(error)
  }
  const release = () => stream.getTracks().forEach((track) => track.stop())
  try {
    if (!prepared.has(audio)) {
      await audio.audioWorklet.addModule("/pika/mic-worklet.js")
      prepared.add(audio)
    }
    const source = audio.createMediaStreamSource(stream)
    const node = new AudioWorkletNode(audio, "pika-mic")
    node.port.onmessage = ({ data }: MessageEvent<Float32Array>) =>
      onSound(data, audio.sampleRate)
    source.connect(node)
    // Its output is silence, but a node that leads nowhere may not be run at all.
    node.connect(audio.destination)
    return {
      stream,
      close() {
        node.port.onmessage = null
        source.disconnect()
        node.disconnect()
        release()
      },
    }
  } catch (error) {
    release()
    throw problemWith(error)
  }
}
