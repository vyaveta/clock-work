"use client"

import { useEffect, useState, useSyncExternalStore } from "react"
import { hushMusic } from "@/features/music/components/music-player"
import { audioContext } from "@/features/pika/client/audio"
import { listen } from "@/features/pika/client/listen"
import { stopPika, usePikaState } from "@/features/pika/client/session"
import { speak } from "@/features/pika/client/speak"
import {
  usableLinks,
  type PikaSetup,
} from "@/features/pika/hooks/use-pika-setup"
import { sayToPika } from "../client/api"
import { createTalk, START } from "../client/talk"

/** The talk with Pika about someone's life, for as long as the page is open. */
export function useTalk({ now, noteFailure, refresh }: PikaSetup) {
  const [talk] = useState(() =>
    createTalk({
      // Read when it is needed: "mute yourself" has to count for the very next answer.
      get settings() {
        return now().settings
      },
      links: (job) => usableLinks(now(), job),
      async say(text, signal) {
        try {
          const answer = await sayToPika(text, signal)
          // An AI that couldn't answer is resting now, and the page says so.
          if (answer.note) refresh()
          return answer
        } catch (error) {
          if (!signal.aborted) refresh()
          throw error
        }
      },
      speak,
      listen,
      onFail: noteFailure,
      hush: hushMusic,
      unlock: () => void audioContext(),
      alone: stopPika,
    })
  )
  const state = useSyncExternalStore(talk.subscribe, talk.state, () => START)

  useEffect(
    () => () => {
      talk.stop()
      hushMusic(false)
    },
    [talk]
  )

  // Pika was asked something in its panel, so this has to be quiet.
  const { phase } = usePikaState()
  useEffect(() => {
    if (phase !== "idle") talk.stop()
  }, [phase, talk])

  return { talk, state }
}
