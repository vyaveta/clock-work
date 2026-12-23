/** What Pika didn't understand, kept on this device, so the person can see what to say differently. */
import { useSyncExternalStore } from "react"

const SAVED = "pika-missed"
const KEPT = 50

const listeners = new Set<() => void>()
const NONE: string[] = []
let raw: string | null = null
let read = NONE

function missed(): string[] {
  const saved = localStorage.getItem(SAVED)
  if (saved === raw) return read
  raw = saved
  try {
    const list: unknown = JSON.parse(saved ?? "[]")
    read = Array.isArray(list)
      ? list.filter((item): item is string => typeof item === "string")
      : NONE
  } catch {
    read = NONE
  }
  return read
}

function keep(list: string[]) {
  localStorage.setItem(SAVED, JSON.stringify(list))
  listeners.forEach((listener) => listener())
}

export function noteMissed(words: string) {
  const same = (item: string) => item.toLowerCase() === words.toLowerCase()
  keep([words, ...missed().filter((item) => !same(item))].slice(0, KEPT))
}

export const clearMissed = () => keep([])

export const useMissed = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    missed,
    () => NONE
  )
