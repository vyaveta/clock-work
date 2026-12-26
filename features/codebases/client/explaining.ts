/**
 * Explanations that are being written right now. They go on while the person looks at another box, and are kept in
 * their database once they are complete. It knows nothing of React, so it can be tested with a stand-in for the server.
 */
import type { ExplainLine, Level, Note } from "../types"

export type Ask = { id: string; target: string; level: Level }

export type Writing = {
  text: string
  /** The AI that is writing. */
  by: string | null
  /** Services that couldn't, one after another. */
  notes: string[]
  /** Why there is no explanation. */
  problem: string | null
}

/** Explaining one box after another. */
export type Round = {
  level: Level
  done: number
  total: number
  problem: string | null
  isRunning: boolean
}

export type ExplainingEnv = {
  /** Explains a box, a function, a request or a table. */
  explain: (ask: Ask, signal: AbortSignal) => AsyncIterable<ExplainLine>
  /** Names the boxes, and says what the whole is about. */
  explainAll: (
    id: string,
    level: Level,
    signal: AbortSignal
  ) => Promise<{ note: Note; saved: boolean; switched: string }>
  onNote: (id: string, note: Note) => void
  /** A service has run out, so the page has to ask again which ones are left. */
  onSwitched: () => void
  /** It is only on the screen: the database didn't take it. */
  onUnsaved: () => void
}

const NEW: Writing = { text: "", by: null, notes: [], problem: null }
const LOST = "The connection was lost before the explanation was complete."

const nameOf = ({ id, target, level }: Ask) => `${id} ${level} ${target}`

export function createExplaining(env: ExplainingEnv) {
  const writing = new Map<string, Writing>()
  const rounds = new Map<string, Round>()
  const stopping = new Map<string, AbortController>()
  const listeners = new Set<() => void>()
  const tell = () => listeners.forEach((listener) => listener())

  function change(name: string, patch: Partial<Writing>) {
    writing.set(name, { ...(writing.get(name) ?? NEW), ...patch })
    tell()
  }

  async function write(ask: Ask, signal: AbortSignal): Promise<Note> {
    const name = nameOf(ask)
    const add = (note: string) =>
      change(name, { notes: [...(writing.get(name)?.notes ?? []), note] })
    if (ask.target === "overview") {
      const { note, saved, switched } = await env.explainAll(
        ask.id,
        ask.level,
        signal
      )
      if (switched) env.onSwitched()
      if (!saved) env.onUnsaved()
      return note
    }
    let text = ""
    for await (const line of env.explain(ask, signal))
      switch (line.kind) {
        case "start":
          text = ""
          change(name, { text, by: line.by })
          break
        case "text":
          text += line.text
          change(name, { text })
          break
        case "switched":
          add(line.note)
          env.onSwitched()
          break
        case "failed":
          env.onSwitched()
          throw new Error(line.message)
        case "done":
          if (!line.saved) env.onUnsaved()
          return line.note
      }
    throw new Error(LOST)
  }

  /** Explains something. False when that didn't work, or when it was stopped. */
  async function explain(ask: Ask): Promise<boolean> {
    const name = nameOf(ask)
    // It is being written already.
    if (stopping.has(name)) return false
    const stop = new AbortController()
    stopping.set(name, stop)
    writing.set(name, NEW)
    tell()
    try {
      const note = await write(ask, stop.signal)
      if (stop.signal.aborted) return false
      writing.delete(name)
      env.onNote(ask.id, note)
      return true
    } catch (error) {
      if (!stop.signal.aborted)
        change(name, {
          text: "",
          problem:
            error instanceof Error && error.name !== "TypeError"
              ? error.message
              : LOST,
        })
      return false
    } finally {
      if (stopping.get(name) === stop) stopping.delete(name)
      tell()
    }
  }

  function stop(ask: Ask) {
    const name = nameOf(ask)
    stopping.get(name)?.abort()
    stopping.delete(name)
    writing.delete(name)
    tell()
  }

  /** Explains one after another, until it is stopped or something doesn't work. */
  async function explainEach(id: string, level: Level, targets: string[]) {
    if (rounds.get(id)?.isRunning) return
    const round: Round = {
      level,
      done: 0,
      total: targets.length,
      problem: null,
      isRunning: true,
    }
    // Another one can be started after this one was stopped. Then this one is over.
    const own = { round }
    const update = (patch: Partial<Round>) => {
      if (rounds.get(id) !== own.round) return false
      own.round = { ...own.round, ...patch }
      rounds.set(id, own.round)
      tell()
      return own.round.isRunning
    }
    rounds.set(id, round)
    tell()
    for (const target of targets) {
      const ask = { id, target, level }
      const isDone = await explain(ask)
      if (!isDone) {
        const problem = writing.get(nameOf(ask))?.problem
        // The person stopped only this one, or is having it written already: on with the next.
        if (!problem && update({})) continue
        update({ isRunning: false, problem: problem ?? null })
        return
      }
      if (!update({ done: own.round.done + 1 })) return
    }
    if (rounds.get(id) === own.round) rounds.delete(id)
    tell()
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    /** What is being written about something, or why that didn't work. */
    writing: (ask: Ask) => writing.get(nameOf(ask)) ?? null,
    round: (id: string) => rounds.get(id) ?? null,
    explain,
    stop,
    explainEach,
    /** Ends a round. The box that is being explained is finished. */
    stopRound(id: string) {
      rounds.delete(id)
      tell()
    },
  }
}

export type Explaining = ReturnType<typeof createExplaining>
