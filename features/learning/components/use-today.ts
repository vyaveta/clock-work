"use client"

import { useSyncExternalStore } from "react"
import { localDay } from "../lib/dates"

const everyMinute = (onChange: () => void) => {
  const timer = setInterval(onChange, 60_000)
  return () => clearInterval(timer)
}

/** The person's own day, and "" while rendering on the server. It rolls over at their midnight. */
export const useToday = () =>
  useSyncExternalStore(
    everyMinute,
    () => localDay(),
    () => ""
  )
