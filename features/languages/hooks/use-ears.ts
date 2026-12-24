"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { hushMusic } from "@/features/music/components/music-player"
import { audioContext } from "@/features/pika/client/audio"
import { listen, type Listening } from "@/features/pika/client/listen"
import { stopPika } from "@/features/pika/client/session"
import { usableLinks, usePikaSetup } from "@/features/pika/hooks/use-pika-setup"
import { failureOf } from "@/features/pika/lib/chain"

type Phase = "idle" | "opening" | "listening" | "hearing"

/** Hearing someone say something in the language they learn, with the services set up for Pika. */
export function useEars(speech: string) {
  const { now, noteFailure } = usePikaSetup()
  const [state, setState] = useState<{
    phase: Phase
    /** The words so far. */
    heard: string
    /** Why it couldn't hear anything. */
    trouble: string
  }>({ phase: "idle", heard: "", trouble: "" })
  const listening = useRef<Listening | null>(null)

  const cancel = useCallback(() => {
    if (!listening.current) return
    listening.current.cancel()
    listening.current = null
    hushMusic(false)
    setState({ phase: "idle", heard: "", trouble: "" })
  }, [])
  useEffect(() => cancel, [cancel])

  /** Resolves to what was said. Null when it was stopped or nothing was heard. */
  const hear = useCallback(async (): Promise<string | null> => {
    cancel()
    audioContext()
    stopPika()
    hushMusic(true)
    setState({ phase: "opening", heard: "", trouble: "" })
    const mine = listen(
      {
        links: usableLinks(now(), "listen"),
        language: speech,
        learning: true,
        onFail: (link, failure) => {
          if (["quota", "key", "busy"].includes(failure.reason))
            noteFailure("listen", link, failure)
        },
      },
      {
        onWords: (heard) => {
          if (listening.current === mine)
            setState((before) => ({ ...before, heard }))
        },
        onPhase: (phase) => setState((before) => ({ ...before, phase })),
      }
    )
    listening.current = mine
    let words = ""
    let trouble = ""
    try {
      words = await mine.words
      if (!words)
        trouble = "I didn't hear anything. Is the right microphone on?"
    } catch (error) {
      trouble = failureOf(error).message
    }
    if (listening.current !== mine) return null
    listening.current = null
    hushMusic(false)
    setState({ phase: "idle", heard: words, trouble })
    return words || null
  }, [cancel, noteFailure, now, speech])

  return {
    ...state,
    hear,
    /** Enough said: use it. */
    finish: useCallback(() => listening.current?.finish(), []),
    cancel,
  }
}
export type Ears = ReturnType<typeof useEars>
