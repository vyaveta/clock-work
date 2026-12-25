/**
 * Something to say to Pika as soon as the talk is open: from another part of the page, or from Pika's panel. It is only
 * in memory, because what people say about their life has no place in an address.
 */
import { useSyncExternalStore } from "react"

type Told = {
  text: string
  /** It was said and not typed, so the answer is read out too. */
  spoken: boolean
}

let waiting: Told | null = null
const listeners = new Set<() => void>()

function set(told: Told | null) {
  waiting = told
  listeners.forEach((listener) => listener())
}

export function tellSoon(text: string, spoken = false) {
  const words = text.trim()
  set(words ? { text: words, spoken } : null)
}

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
