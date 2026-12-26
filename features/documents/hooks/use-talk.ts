"use client"

import { useEffect, useState, useSyncExternalStore } from "react"
import { hushMusic } from "@/features/music/components/music-player"
import { audioContext } from "@/features/pika/client/audio"
import { listen } from "@/features/pika/client/listen"
import { stopPika, usePikaState } from "@/features/pika/client/session"
import { speak } from "@/features/pika/client/speak"
import { usableLinks, usePikaSetup } from "@/features/pika/hooks/use-pika-setup"
import { askFiles } from "../client/api"
import { createTalk, START, type TalkEnv } from "../client/talk"

/** A conversation about one file, or about all of them, for as long as its page is open. */
export const useTalk = (file: string) =>
  useTalkWith({
    ask: (question, signal) => askFiles({ file, ...question }, signal),
  })

/** An AI that couldn't answer is resting from then on, and the page has to say so. */
const watched = (ask: TalkEnv["ask"], onSwitched: () => void) =>
  async function* (...question: Parameters<TalkEnv["ask"]>) {
    let changed = false
    for await (const line of ask(...question)) {
      changed ||= line.kind === "switched"
      yield line
    }
    if (changed) onSwitched()
  }

/** A conversation about something, for as long as its page is open. What it is about can change on the way. */
export function useTalkWith({ ask, plain }: Pick<TalkEnv, "ask" | "plain">) {
  const setup = usePikaSetup()
  const { now, noteFailure, refresh } = setup
  const [talk] = useState(() =>
    createTalk({
      // Read when it is needed: "mute yourself" has to count for the very next answer.
      get settings() {
        return now().settings
      },
      links: (job) => usableLinks(now(), job),
      ask: watched(ask, refresh),
      plain,
      speak,
      listen,
      onFail: noteFailure,
      hush: hushMusic,
      unlock: () => void audioContext(),
      alone: stopPika,
    })
  )
  const state = useSyncExternalStore(talk.subscribe, talk.state, () => START)
  useEffect(() => talk.turnTo({ ask: watched(ask, refresh), plain }))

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
