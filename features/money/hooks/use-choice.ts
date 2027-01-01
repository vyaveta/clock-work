"use client"

import { useMemo, useSyncExternalStore } from "react"
import { LEARNING_AI } from "@/features/learning/ai-providers"
import type { PikaSetup } from "@/features/pika/hooks/use-pika-setup"
import type { Choice } from "../lib/sight"

const STORAGE = "money-chat-ai"
const listeners = new Set<() => void>()

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  window.addEventListener("storage", listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener("storage", listener)
  }
}

export function choose(choice: Choice | null) {
  if (choice) localStorage.setItem(STORAGE, JSON.stringify(choice))
  else localStorage.removeItem(STORAGE)
  listeners.forEach((listener) => listener())
}

/** The AI that was picked for the chat on this device. Null: whichever Pika would use. */
export function useChoice({ keys }: Pick<PikaSetup, "keys">): Choice | null {
  const raw = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(STORAGE),
    () => null
  )
  return useMemo(() => {
    try {
      const choice = JSON.parse(raw ?? "null") as Choice | null
      const info = choice && LEARNING_AI[choice.provider]
      const isThere = keys.some(
        ({ id, type }) =>
          id === choice?.credentialId && type === info?.credentialType
      )
      // A key that was deleted can't be used any more.
      return choice && choice.model && isThere ? choice : null
    } catch {
      return null
    }
  }, [raw, keys])
}
