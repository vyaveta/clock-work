"use client"

import { useEffect, useMemo, useState, useSyncExternalStore } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { hushMusic } from "@/features/music/components/music-player"
import { useTRPC } from "@/trpc/client"
import { deviceVoices, voicesFor, voicesReady } from "../client/browser-voice"
import { startKokoro } from "../client/kokoro"
import { stopPika, usePikaState } from "../client/session"
import { speak } from "../client/speak"
import { createSteadyVoice, START } from "../client/steady-voice"
import { usableLinks, usePikaSetup } from "./use-pika-setup"

/** Pika's voice, the same one from `begin` on. For as long as what uses it is on the page. */
export function useSteadyVoice() {
  const { now, noteFailure } = usePikaSetup()
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const [voice] = useState(() =>
    createSteadyVoice({
      ready: () =>
        Promise.all([
          // Without the settings the browser's voice would start, and the chosen one take over later.
          queryClient
            .ensureQueryData(trpc.pika.setup.queryOptions())
            .catch(() => null),
          voicesReady(),
        ]),
      links: () => usableLinks(now(), "speak"),
      deviceVoice: (picked) =>
        (
          deviceVoices().find(({ voiceURI }) => voiceURI === picked) ??
          voicesFor(now().settings.language)[0]
        )?.voiceURI ?? null,
      manner: () => {
        const { language, speed } = now().settings
        return { language, speed }
      },
      warm: ({ service }) => {
        if (service.id === "kokoro") startKokoro().catch(() => {})
      },
      speak,
      onFail: (link, failure) => noteFailure("speak", link, failure),
      hush: hushMusic,
      alone: stopPika,
    })
  )
  const state = useSyncExternalStore(voice.subscribe, voice.state, () => START)

  useEffect(() => () => voice.stop(), [voice])

  // Pika was asked something in its panel, so this has to be quiet.
  const { phase } = usePikaState()
  useEffect(() => {
    if (phase !== "idle") voice.stop()
  }, [phase, voice])

  return useMemo(
    () => ({
      ...state,
      begin: voice.begin,
      say: voice.say,
      stop: voice.stop,
    }),
    [state, voice]
  )
}
