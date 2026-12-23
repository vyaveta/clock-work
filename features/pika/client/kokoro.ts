/** Kokoro, the voice that runs on this device. See public/pika/kokoro-worker.js. */
import { useSyncExternalStore } from "react"
import { fail } from "../lib/chain"

/** Remembered on this device only: the voice has to be downloaded on each one. */
const SAVED = "pika-kokoro"

export type KokoroState = {
  phase: "off" | "loading" | "ready" | "failed"
  /** Of the download, from 0 to 1. */
  progress: number
  problem: string
}

const OFF: KokoroState = { phase: "off", progress: 0, problem: "" }
let state = OFF
const listeners = new Set<() => void>()

function set(patch: Partial<KokoroState>) {
  state = { ...state, ...patch }
  listeners.forEach((listener) => listener())
}

export const useKokoro = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => state,
    () => OFF
  )

/** Whether it was downloaded here before, so it can start from the browser's own copy. */
export const hasKokoro = () =>
  typeof window !== "undefined" && localStorage.getItem(SAVED) === "yes"

type Answer =
  | { kind: "progress"; part: number }
  | {
      kind: "done"
      id: number
      audio?: Float32Array<ArrayBuffer>
      rate?: number
    }
  | { kind: "failed"; id: number; message: string }

type Sound = { samples: Float32Array<ArrayBuffer>; rate: number }

let worker: Worker | null = null
let last = 0
const waiting = new Map<
  number,
  { resolve: (sound: Sound) => void; reject: (error: Error) => void }
>()

function open() {
  if (worker) return worker
  const made = new Worker("/pika/kokoro-worker.js", { type: "module" })
  made.onmessage = ({ data }: MessageEvent<Answer>) => {
    if (data.kind === "progress") return set({ progress: data.part })
    const asked = waiting.get(data.id)
    waiting.delete(data.id)
    if (data.kind === "failed") asked?.reject(new Error(data.message))
    else
      asked?.resolve({
        samples: data.audio ?? new Float32Array(),
        rate: data.rate ?? 24_000,
      })
  }
  made.onerror = () => {
    // It could not start at all, so nothing will answer.
    for (const { reject } of waiting.values())
      reject(new Error("It could not start."))
    waiting.clear()
    worker = null
  }
  worker = made
  return made
}

const request = (message: object) =>
  new Promise<Sound>((resolve, reject) => {
    const id = ++last
    waiting.set(id, { resolve, reject })
    open().postMessage({ id, ...message })
  })

let starting: Promise<void> | null = null

/** Downloads the voice, or starts the one that is already here. */
export function startKokoro(): Promise<void> {
  if (state.phase === "ready") return Promise.resolve()
  starting ??= (async () => {
    set({ phase: "loading", progress: 0, problem: "" })
    try {
      await request({ kind: "load" })
      localStorage.setItem(SAVED, "yes")
      set({ phase: "ready", progress: 1 })
    } catch (error) {
      worker?.terminate()
      worker = null
      set({
        phase: "failed",
        problem: `Kokoro could not be loaded. ${(error as Error).message}`,
      })
      throw fail("unsupported", "Kokoro could not be loaded on this device.")
    } finally {
      starting = null
    }
  })()
  return starting
}

/** Takes the voice off this device again. */
export async function removeKokoro() {
  worker?.terminate()
  worker = null
  localStorage.removeItem(SAVED)
  set(OFF)
  await Promise.all(
    ["transformers-cache", "kokoro-voices"].map((name) => caches.delete(name))
  )
}

export async function sayWithKokoro(
  text: string,
  voice: string,
  speed: number
): Promise<Sound> {
  await startKokoro()
  try {
    return await request({ kind: "say", text, voice, speed })
  } catch {
    throw fail("busy", "Kokoro could not say that.")
  }
}
