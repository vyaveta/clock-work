/**
 * Working out what a file's passages are about goes on for a while: a free service only takes so many a minute. This
 * keeps asking the server for the next part for as long as the app is open. Whatever is left is carried on with the
 * next time the files are opened, on any device.
 */
import { useSyncExternalStore } from "react"
import type { EmbedProgress } from "../types"

export type Embedding = EmbedProgress & {
  /** Waiting: the service takes more in a moment. Stopped: it won't go on by itself. */
  phase: "working" | "waiting" | "stopped" | "done"
}

type Embed = (id: string) => Promise<EmbedProgress>

let state: ReadonlyMap<string, Embedding> = new Map()
const listeners = new Set<() => void>()
const NONE: ReadonlyMap<string, Embedding> = new Map()

function set(id: string, embedding: Embedding) {
  state = new Map(state).set(id, embedding)
  listeners.forEach((listener) => listener())
}

export const useEmbeddings = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    () => state,
    () => NONE
  )

const pause = (seconds: number) =>
  new Promise((resolve) => setTimeout(resolve, seconds * 1000))

/** One file at a time, so they don't use up each other's minute. */
let line: Promise<unknown> = Promise.resolve()

async function work(
  id: string,
  embed: Embed,
  wait: (seconds: number) => Promise<unknown>
) {
  let last: EmbedProgress = state.get(id)!
  let failures = 0
  // Gone from the list: the file was removed.
  while (state.has(id)) {
    try {
      last = await embed(id)
      failures = 0
    } catch (error) {
      if (++failures < 3) {
        await wait(5 * failures)
        continue
      }
      last = {
        ...last,
        problem:
          error instanceof Error ? error.message : "Something went wrong.",
      }
    }
    if (!state.has(id)) return
    if (last.embedded >= last.passages)
      return set(id, { ...last, phase: "done" })
    if (last.problem || last.needsKey)
      return set(id, { ...last, phase: "stopped" })
    if (last.wait) {
      set(id, { ...last, phase: "waiting" })
      await wait(last.wait)
    } else set(id, { ...last, phase: "working" })
  }
}

/** Goes on with a file. `again`: also when it had stopped by itself. */
export function keepEmbedding(
  file: { id: string; embedded: number; passages: number },
  embed: Embed,
  { again = false, wait = pause } = {}
): Promise<unknown> {
  const { id, embedded, passages } = file
  const known = state.get(id)
  if (embedded >= passages && !known) return line
  if (known && !(again && known.phase === "stopped")) return line
  set(id, { embedded, passages, phase: "working" })
  line = line.then(() => work(id, embed, wait))
  return line
}

export function forgetEmbedding(id: string) {
  const left = new Map(state)
  left.delete(id)
  state = left
  listeners.forEach((listener) => listener())
}
