"use client"

import { useSyncExternalStore } from "react"

/** A phone's width, where four boxes next to each other would be too small to read. */
const NARROW = "(max-width: 639px)"

const subscribe = (onChange: () => void) => {
  const query = window.matchMedia(NARROW)
  query.addEventListener("change", onChange)
  return () => query.removeEventListener("change", onChange)
}

export const useNarrow = () =>
  useSyncExternalStore(
    subscribe,
    () => window.matchMedia(NARROW).matches,
    () => false
  )
