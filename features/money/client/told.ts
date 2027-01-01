/**
 * Something to say in the chat as soon as it is open, from Pika's panel. Only in memory: what someone paid has no place
 * in an address.
 */
import { useSyncExternalStore } from "react"

let waiting: string | null = null
const listeners = new Set<() => void>()

function set(text: string | null) {
  waiting = text
  listeners.forEach((listener) => listener())
}

export const tellSoon = (text: string) => set(text.trim() || null)

/** What is waiting to be said. It is taken: a second one who asks gets nothing. */
export function takeTold() {
  const told = waiting
  if (told) set(null)
  return told
}

export const useTold = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    () => waiting,
    () => null
  )
