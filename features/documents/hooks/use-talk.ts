"use client"

import { useEffect, useState, useSyncExternalStore } from "react"
import { hushMusic } from "@/features/music/components/music-player"
import { audioContext } from "@/features/pika/client/audio"
import { listen } from "@/features/pika/client/listen"
import { stopPika, usePikaState } from "@/features/pika/client/session"
import { speak } from "@/features/pika/client/speak"
import { usableLinks, usePikaSetup } from "@/features/pika/hooks/use-pika-setup"
import { askFiles } from "../client/api"
import { createTalk, START } from "../client/talk"

/** A conversation about one file, or about all of them, for as long as its page is open. */
export function useTalk(file: string) {
  const setup = usePikaSetup()
  const { now, noteFailure, refresh } = setup
  const [talk] = useState(() =>
    createTalk({
      // Read when it is needed: "mute yourself" has to count for the very next answer.
      get settings() {
        return now().settings
      },
      links: (job) => usableLinks(now(), job),
      async *ask(question, signal) {
        let changed = false
        for await (const line of askFiles({ file, ...question }, signal)) {
          changed ||= line.kind === "switched"
          yield line
        }
        // An AI that couldn't answer is resting now, and the page says so.
        if (changed) refresh()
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

  return { talk, state, setup }
}
