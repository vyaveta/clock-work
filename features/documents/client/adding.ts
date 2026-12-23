/**
 * Adding files: reading them on this device, and sending their text in parts. It belongs to no page, so it carries on
 * while the person looks at something else in the app.
 */
import { useSyncExternalStore } from "react"
import {
  charactersIn,
  UnreadableFile,
  type ReadDocument,
} from "../lib/document"
import { cutPassages, type Passage } from "../lib/passages"
import {
  countedPages,
  filesProblem,
  pagesProblem,
  type FileLimits,
} from "../limits"
import { BATCH, FILE_NAME, type FileSummary, type LearningFile } from "../types"
import type { NewFile } from "./api"

export type Adding = {
  key: number
  name: string
  phase: "waiting" | "reading" | "sending" | "failed"
  /** How much of that is done, from 0 to 1. */
  part: number
  problem?: string
}

export type AddingEnv = {
  limits: FileLimits
  /** Files the person has already. */
  used: number
  /** Where the text goes. Null: where the last one went. */
  credentialId: string | null
  read: (
    file: File,
    watch: {
      onPages: (pages: number) => void
      onProgress: (part: number) => void
      signal: AbortSignal
    }
  ) => Promise<ReadDocument>
  start: (file: NewFile) => Promise<{ file: LearningFile }>
  send: (id: string, passages: Passage[]) => Promise<{ file: FileSummary }>
  remove: (id: string) => Promise<unknown>
  /** All of its text has arrived. `alone`: it was the only one that was added. */
  onAdded: (file: FileSummary, alone: boolean) => void
}

let state: readonly Adding[] = []
const NONE: readonly Adding[] = []
const listeners = new Set<() => void>()
const stopping = new Map<number, AbortController>()
let lastKey = 0
/** One at a time: reading a long file keeps a phone busy. */
let line: Promise<unknown> = Promise.resolve()

/** Closing the page now would leave half a file behind. */
const warn = (event: BeforeUnloadEvent) => event.preventDefault()

function set(next: readonly Adding[]) {
  const busy = (items: readonly Adding[]) =>
    items.some(({ phase }) => phase !== "failed")
  if (typeof window !== "undefined" && busy(next) !== busy(state)) {
    if (busy(next)) window.addEventListener("beforeunload", warn)
    else window.removeEventListener("beforeunload", warn)
  }
  state = next
  listeners.forEach((listener) => listener())
}
const change = (key: number, patch: Partial<Adding>) =>
  set(state.map((item) => (item.key === key ? { ...item, ...patch } : item)))
const drop = (key: number) => set(state.filter((item) => item.key !== key))

export const useAdding = () =>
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
export const addingNow = () => state

/** Parts small enough for one request each. */
export function batches(passages: Passage[]): Passage[][] {
  const parts: Passage[][] = []
  let size = 0
  for (const passage of passages) {
    const part = parts.at(-1)
    if (
      !part ||
      part.length >= BATCH.passages ||
      size + passage.content.length > BATCH.characters
    ) {
      parts.push([passage])
      size = 0
    } else part.push(passage)
    size += passage.content.length
  }
  return parts
}

async function add(key: number, file: File, alone: boolean, env: AddingEnv) {
  const stop = stopping.get(key)!
  const { signal } = stop
  let id: string | null = null
  try {
    signal.throwIfAborted()
    change(key, { phase: "reading" })
    const refuse = (pages: number) => {
      const problem = pagesProblem(pages, env.limits)
      if (problem) throw new UnreadableFile(problem)
    }
    const read = await env.read(file, {
      onPages: refuse,
      onProgress: (part) => change(key, { part }),
      signal,
    })
    signal.throwIfAborted()
    const characters = charactersIn(read.pages)
    refuse(countedPages(read.pages.length, characters))
    const passages = cutPassages(read)
    change(key, { phase: "sending", part: 0 })
    const started = await env.start({
      name: file.name.slice(-FILE_NAME),
      kind: read.kind,
      pages: read.pages.length,
      guessed: read.guessed,
      empty: read.empty,
      size: file.size,
      characters,
      passages: passages.length,
      sections: read.sections,
      credentialId: env.credentialId,
    })
    id = started.file.id
    let kept: FileSummary = started.file
    const parts = batches(passages)
    for (const [index, part] of parts.entries()) {
      signal.throwIfAborted()
      kept = (await env.send(id, part)).file
      change(key, { part: (index + 1) / parts.length })
    }
    signal.throwIfAborted()
    drop(key)
    env.onAdded(kept, alone)
  } catch (error) {
    // Half a file is no use to anyone.
    if (id) void env.remove(id).catch(() => {})
    if (signal.aborted) return drop(key)
    change(key, {
      phase: "failed",
      problem:
        error instanceof Error && error.name !== "TypeError"
          ? error.message
          : "The server can't be reached. Check your connection, and try again.",
    })
  } finally {
    stopping.delete(key)
  }
}

export function addFiles(files: File[], env: AddingEnv): Promise<unknown> {
  let count = env.used + state.filter(({ phase }) => phase !== "failed").length
  const items = files.map((file) => {
    const problem = filesProblem(count, env.limits)
    if (!problem) count++
    return { file, key: ++lastKey, problem }
  })
  set([
    ...state,
    ...items.map(
      ({ file, key, problem }): Adding => ({
        key,
        name: file.name,
        part: 0,
        ...(problem ? { phase: "failed", problem } : { phase: "waiting" }),
      })
    ),
  ])
  const fitting = items.filter(({ problem }) => !problem)
  for (const { file, key } of fitting) {
    stopping.set(key, new AbortController())
    line = line.then(() => add(key, file, fitting.length === 1, env))
  }
  return line
}

/** Stops adding one, or takes away the note that it didn't work. */
export function dismissAdding(key: number) {
  const stop = stopping.get(key)
  if (stop) stop.abort()
  // One that waits is taken out at once. One that is being read notices by itself.
  const item = state.find((other) => other.key === key)
  if (!stop || item?.phase === "waiting") drop(key)
}
