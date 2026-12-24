"use client"

import { useEffect, useState, useSyncExternalStore } from "react"
import { savePractice } from "../client/api"
import { createRound } from "../client/round"
import type { Question } from "../lib/exercises"

/** A round of practice for as long as it is on the page. */
export function useRound(
  questions: Question[],
  language: string,
  today: string,
  onSaved: () => void
) {
  const [round] = useState(() =>
    createRound(questions, {
      save: async (missed, minutes) => {
        await savePractice({
          language,
          today,
          minutes: Math.min(60, minutes),
          missed,
        })
        onSaved()
      },
      now: () => Date.now(),
    })
  )
  const state = useSyncExternalStore(round.subscribe, round.state, round.state)
  useEffect(() => {
    window.addEventListener("pagehide", round.end)
    return () => {
      window.removeEventListener("pagehide", round.end)
      round.end()
    }
  }, [round])
  return { round, state }
}
