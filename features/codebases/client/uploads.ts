/**
 * Sends code to the person's own database, in batches. It belongs to no page, so it carries on while they look at
 * something else in the app, and it goes on where it stopped when something was in the way. It knows nothing of React
 * or of the network, so it can be tested without them.
 */
import { changesOf, type Known } from "../lib/update"
import type { Codebase, SentFile } from "../types"
import { each, type Ready } from "./gather"

/** Characters in one request. Hosts take no more than about four megabytes at once. */
const BATCH = 800_000
const FILES_IN_BATCH = 400
/** Requests that are on their way together: more would only wait for each other in a small database. */
const LANES = 2

export type Upload = {
  /** The codebase. */
  id: string
  name: string
  phase: "sending" | "mapping" | "failed"
  /** How much has arrived, from 0 to 1. */
  part: number
  /** Why it stopped. */
  problem?: string
}

export type Job = {
  id: string
  name: string
  files: Ready[]
  /** Files that aren't in the project any more. */
  gone: string[]
}

export type UploadEnv = {
  hashes: (id: string, signal: AbortSignal) => Promise<{ files: Known[] }>
  send: (id: string, files: SentFile[], signal: AbortSignal) => Promise<unknown>
  finish: (id: string, gone: string[], signal: AbortSignal) => Promise<Codebase>
  /** Whether it is worth trying again right away. */
  isPassing: (error: unknown) => boolean
  wait: (ms: number) => Promise<unknown>
  onDone: (codebase: Codebase) => void
  onLeaving: (isBusy: boolean) => void
}

/** Cuts a long text into pieces that end with a line, or at least not inside of a character. */
export function cut(text: string, most: number): string[] {
  const pieces: string[] = []
  for (let from = 0; from < text.length; ) {
    let end = Math.min(from + most, text.length)
    if (end < text.length) {
      const line = text.lastIndexOf("\n", end - 1) + 1
      if (line > from + most / 2) end = line
      else if (/[\uD800-\uDBFF]/.test(text[end - 1])) end--
    }
    pieces.push(text.slice(from, end))
    from = end
  }
  return pieces
}

/** Puts files together until a request is full. Files that don't fit into one are left for \`cut\`. */
export function batchesOf(
  files: Ready[],
  most = BATCH
): { batches: SentFile[][]; long: Ready[] } {
  const batches: SentFile[][] = []
  const long: Ready[] = []
  let size = Infinity
  for (const file of files) {
    const { path, text } = file
    if (text.length > most) {
      long.push(file)
      continue
    }
    if (size + text.length > most || batches.at(-1)!.length >= FILES_IN_BATCH) {
      batches.push([])
      size = 0
    }
    batches.at(-1)!.push({ path, text })
    size += text.length + path.length
  }
  return { batches, long }
}

export function createUploads(env: UploadEnv) {
  let all: readonly Upload[] = []
  const listeners = new Set<() => void>()
  const jobs = new Map<string, Job>()
  const running = new Map<string, AbortController>()

  const isBusy = (items: readonly Upload[]) =>
    items.some(({ phase }) => phase !== "failed")
  function set(next: readonly Upload[]) {
    if (isBusy(next) !== isBusy(all)) env.onLeaving(isBusy(next))
    all = next
    listeners.forEach((listener) => listener())
  }
  const change = (id: string, patch: Partial<Upload>) =>
    set(all.map((one) => (one.id === id ? { ...one, ...patch } : one)))

  /** Tries something again when it was only a hiccup. */
  async function patiently<T>(
    work: () => Promise<T>,
    signal: AbortSignal
  ): Promise<T> {
    for (const pause of [1000, 4000]) {
      try {
        return await work()
      } catch (error) {
        if (signal.aborted || !env.isPassing(error)) throw error
        await env.wait(pause)
        signal.throwIfAborted()
      }
    }
    return work()
  }

  async function run({ id, files, gone }: Job, signal: AbortSignal) {
    // Whatever is there already doesn't have to be sent again.
    const { files: known } = await patiently(
      () => env.hashes(id, signal),
      signal
    )
    const { added, changed } = changesOf(files, known, [])
    const wanted = new Set([...added, ...changed])
    const left = files.filter(({ path }) => wanted.has(path))
    const total = left.reduce((sum, { text }) => sum + text.length, 0)
    let sent = 0
    const arrived = (characters: number) => {
      sent += characters
      change(id, { part: total ? sent / total : 1 })
    }

    const { batches, long } = batchesOf(left)
    await each(batches, LANES, async (batch) => {
      signal.throwIfAborted()
      await patiently(() => env.send(id, batch, signal), signal)
      arrived(batch.reduce((sum, { text }) => sum + text.length, 0))
    })
    for (const { path, text } of long) {
      const pieces = cut(text, BATCH)
      // A piece that arrived twice would be in there twice, so after a hiccup the file starts anew.
      await patiently(async () => {
        for (const [at, piece] of pieces.entries()) {
          signal.throwIfAborted()
          await env.send(
            id,
            [
              {
                path,
                text: piece,
                piece: { at, last: at === pieces.length - 1 },
              },
            ],
            signal
          )
        }
      }, signal)
      arrived(text.length)
    }
    change(id, { phase: "mapping", part: 1 })
    return patiently(() => env.finish(id, gone, signal), signal)
  }

  async function start(job: Job): Promise<void> {
    const { id, name } = job
    running.get(id)?.abort()
    const stopping = new AbortController()
    running.set(id, stopping)
    jobs.set(id, job)
    set([
      ...all.filter((one) => one.id !== id),
      { id, name, phase: "sending", part: 0 },
    ])
    try {
      const codebase = await run(job, stopping.signal)
      if (stopping.signal.aborted) return
      jobs.delete(id)
      set(all.filter((one) => one.id !== id))
      env.onDone(codebase)
    } catch (error) {
      if (stopping.signal.aborted) return
      change(id, {
        phase: "failed",
        problem:
          error instanceof Error
            ? error.message
            : "Something went wrong. Try again.",
      })
    } finally {
      if (running.get(id) === stopping) running.delete(id)
    }
  }

  return {
    all: () => all,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    start,
    /** Goes on where it stopped. */
    async again(id: string) {
      const job = jobs.get(id)
      if (job) await start(job)
    },
    /** Stops it, or forgets that it failed. What has arrived stays. */
    drop(id: string) {
      running.get(id)?.abort()
      running.delete(id)
      jobs.delete(id)
      set(all.filter((one) => one.id !== id))
    },
  }
}

export type Uploads = ReturnType<typeof createUploads>
