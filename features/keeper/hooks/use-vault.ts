"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import * as api from "../client/api"
import {
  lockEntry,
  newId,
  openKey,
  unlockEntry,
  type OpenKey,
  type RawKey,
} from "../lib/crypto"
import { entryFrom, type Draft } from "../lib/entry"
import type { LockedEntry, Saved, Vault } from "../types"

/** An open vault. It is only ever in the memory of this page, and gone when the page is left. */
export type Session = {
  vault: Vault
  key: OpenKey
  entries: Saved[]
  /** Entries that couldn't be opened: changed from outside, or damaged. */
  broken: number
}

const byName = (a: Saved, b: Saved) => a.name.localeCompare(b.name)

export async function startSession(
  raw: RawKey,
  vault: Vault,
  locked: LockedEntry[]
): Promise<Session> {
  const key = await openKey(raw, vault.id)
  // From here on only the browser has it.
  raw.fill(0)
  const entries = await Promise.all(
    locked.map((entry) => unlockEntry(key, entry))
  )
  const opened = entries.filter((entry): entry is Saved => entry !== null)
  return {
    vault,
    key,
    entries: opened.sort(byName),
    broken: entries.length - opened.length,
  }
}

export type VaultActions = {
  entries: Saved[]
  save: (draft: Draft, was: Saved | null) => Promise<Saved>
  remove: (entry: Saved) => Promise<void>
}

/** Keeping, changing and removing. Everything is locked here before it goes anywhere. */
export function useVault(
  session: Session,
  change: (update: (session: Session) => Session) => void
): VaultActions {
  const { key, entries } = session
  const save = useCallback(
    async (draft: Draft, was: Saved | null) => {
      const entry = entryFrom(draft, was, new Date().toISOString())
      const id = was?.id ?? newId()
      const version = (was?.version ?? 0) + 1
      await api.putEntry(key.vault, await lockEntry(key, entry, id, version))
      const saved: Saved = { ...entry, id, version }
      change((now) => ({
        ...now,
        entries: [...now.entries.filter((one) => one.id !== id), saved].sort(
          byName
        ),
      }))
      return saved
    },
    [key, change]
  )
  const remove = useCallback(
    async ({ id, version }: Saved) => {
      await api.removeEntry(id, version)
      change((now) => ({
        ...now,
        entries: now.entries.filter((one) => one.id !== id),
      }))
    },
    [change]
  )
  return { entries, save, remove }
}

/** Calls `onIdle` after this long without a touch. It goes by the clock, as a page in the background hardly runs. */
export function useIdle(ms: number, onIdle: () => void) {
  const latest = useRef(onIdle)
  useEffect(() => {
    latest.current = onIdle
  }, [onIdle])
  useEffect(() => {
    let last = Date.now()
    const touched = () => {
      // Waking a computer up is not using the page: it may be someone else.
      if (Date.now() - last >= ms) latest.current()
      last = Date.now()
    }
    const look = () => {
      if (Date.now() - last >= ms) latest.current()
    }
    const events = ["pointerdown", "pointermove", "keydown", "wheel"] as const
    for (const event of events)
      window.addEventListener(event, touched, { passive: true })
    document.addEventListener("visibilitychange", look)
    const timer = setInterval(look, 5_000)
    return () => {
      for (const event of events) window.removeEventListener(event, touched)
      document.removeEventListener("visibilitychange", look)
      clearInterval(timer)
    }
  }, [ms])
}

/** One thing at a time that can go wrong, with the words for it. */
export function useTask() {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState("")
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true)
    setProblem("")
    try {
      await work()
    } catch (error) {
      setProblem(api.messageOf(error))
    } finally {
      setBusy(false)
    }
  }
  return { busy, problem, setProblem, run }
}
