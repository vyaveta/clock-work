"use client"

import { useEffect, useState, useSyncExternalStore } from "react"
import { addTime, getExtras, gradeWord, RequestError } from "../client/api"
import { createStudy } from "../client/study"
import type { StudySet } from "../types"

/** A study session for as long as it is on the page. */
export function useStudy(
  set: StudySet,
  language: string,
  today: string,
  onDone: () => void
) {
  const [study] = useState(() =>
    createStudy(set, {
      today,
      grade: (text, answer, minutes) =>
        gradeWord({ language, text, answer, today, minutes }),
      addTime: (minutes) => addTime({ language, today, minutes }),
      extras: (words, only) => getExtras(language, words, only),
      done: onDone,
      again: (error) => error instanceof RequestError && error.again,
      now: () => Date.now(),
      wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    })
  )
  const state = useSyncExternalStore(study.subscribe, study.state, study.state)

  useEffect(() => {
    window.addEventListener("pagehide", study.end)
    return () => {
      window.removeEventListener("pagehide", study.end)
      study.end()
    }
  }, [study])

  return { study, state }
}
