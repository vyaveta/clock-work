"use client"

import { useEffect, useRef, useState } from "react"
import { askToThink } from "../../client/api"
import { audioContext } from "../../client/audio"
import { listen } from "../../client/listen"
import { stopPika } from "../../client/session"
import { speak } from "../../client/speak"
import type { PikaSetup } from "../../hooks/use-pika-setup"
import { failureOf, type Failure, type Link } from "../../lib/chain"
import type { ListedJob } from "../../services"

export type Trial = {
  phase: "idle" | "busy" | "worked" | "failed"
  text: string
}

const IDLE: Trial = { phase: "idle", text: "" }

/** Only one at a time, and never while Pika itself is talking. */
let stopLast = () => {}

/** Trying one service by itself: say hello, speak a line, or hear one. */
export function useTrial(job: ListedJob, setup: PikaSetup) {
  const [trial, setTrial] = useState<Trial>(IDLE)
  const mine = useRef<() => void>(() => {})
  useEffect(() => () => mine.current(), [])

  const start = async (link: Link) => {
    stopLast()
    stopPika()
    audioContext()
    let over = false
    const stopping = new AbortController()
    let stopWork = () => stopping.abort()
    const stop = () => {
      if (over) return
      over = true
      stopWork()
      setTrial(IDLE)
    }
    stopLast = stop
    mine.current = stop

    const show = (phase: Trial["phase"], text: string) => {
      if (!over) setTrial({ phase, text })
    }
    const failed = (failure: Failure) => {
      if (over) return
      show("failed", failure.message)
      setup.noteFailure(job, link, failure)
    }
    const { language, speed } = setup.settings
    const began = Date.now()
    try {
      if (job === "think") {
        show("busy", "Asking…")
        const { say } = await askToThink(
          link,
          [{ role: "user", content: "Say hello in one short sentence." }],
          {
            path: "/pika",
            screen: "",
            admin: false,
            now: new Date().toDateString(),
            workflow: null,
            workflows: [],
            plans: [],
            languages: [],
            files: [],
            file: null,
          },
          stopping.signal
        )
        show(
          "worked",
          `“${say}” It took ${((Date.now() - began) / 1000).toFixed(1)} seconds.`
        )
      } else if (job === "speak") {
        show("busy", "Speaking…")
        let problem: Failure | null = null
        const saying = speak("Hi, I'm Pika. This is how I sound.", {
          links: [link],
          language,
          speed,
          onFail: (_link, failure) => {
            problem = failure
          },
        })
        stopWork = saying.stop
        await saying.done
        if (problem) return failed(problem)
        show("worked", "It works.")
      } else {
        let problem: Failure | null = null
        const hearing = listen(
          {
            links: [link],
            language,
            onFail: (_link, failure) => {
              problem = failure
            },
          },
          {
            onWords: (words) => show("busy", words),
            onPhase: (phase) =>
              show(
                "busy",
                phase === "opening"
                  ? "Allow the microphone if your browser asks."
                  : phase === "listening"
                    ? "Say something…"
                    : "Working it out…"
              ),
          }
        )
        stopWork = hearing.cancel
        try {
          const words = await hearing.words
          show(
            words ? "worked" : "failed",
            words ? `I heard: “${words}”` : "I didn't hear anything."
          )
        } catch (error) {
          return failed(problem ?? failureOf(error))
        }
      }
      // It works after all, so it needn't rest any longer.
      if (!over && link.problem) setup.wake(job, link.service.id)
    } catch (error) {
      failed(failureOf(error))
    }
  }

  return { trial, start, stop: () => mine.current() }
}
