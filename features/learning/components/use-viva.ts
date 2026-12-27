"use client"

import { useEffect, useState, useSyncExternalStore } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { hushMusic } from "@/features/music/components/music-player"
import { askForViva } from "@/features/pika/client/api"
import { audioContext } from "@/features/pika/client/audio"
import { hurdleOf } from "@/features/pika/client/hurdle"
import { listen } from "@/features/pika/client/listen"
import { callLive } from "@/features/pika/client/live"
import { stopPika, usePikaState } from "@/features/pika/client/session"
import {
  slotsFor,
  usableLinks,
  usePikaSetup,
  type Setup,
} from "@/features/pika/hooks/use-pika-setup"
import { useSteadyVoice } from "@/features/pika/hooks/use-steady-voice"
import { chainFor } from "@/features/pika/lib/chain"
import { useTRPC } from "@/trpc/client"
import { VIVA } from "../options"
import type { LearningPlan, VivaQuestion, VivaReport } from "../types"
import { learningPost } from "./api"
import type { Keep } from "./use-plan"
import { START, vivaOf, type VivaEnv } from "./viva-session"

const OPENER = "[The learner has joined the call. Greet them and begin.]"

/** The person's live Pika, or why it can't be used now. Null when it isn't turned on. */
function liveOf(setup: Setup) {
  const { settings, keys, statuses } = setup
  const [ready] = usableLinks(setup, "live")
  if (ready) return ready
  const [link] = chainFor("live", slotsFor(settings, "live"), {
    keys,
    statuses,
  })
  const hurdle = link && hurdleOf("live", link, settings.language)
  return hurdle
    ? `${link.service.name}, my live voice, can't be used now. ${hurdle.text}.`
    : null
}

/** The voice a call would have, for the person to know before it starts. */
function voiceName(setup: Setup) {
  const live = usableLinks(setup, "live")[0]
  const link = live ?? usableLinks(setup, "speak")[0]
  if (!link) return null
  const { service, slot } = link
  const voices = Array.isArray(service.voices) ? service.voices : []
  const voice = voices.find(({ id }) => id === slot.voice) ?? voices[0]
  return voice ? `${service.name}, ${voice.name}` : service.name
}

/** A topic's one-on-one with Pika. `active`: it is being looked at. Out of sight, the call is on hold. */
export function useViva(
  planId: string,
  topicId: string,
  today: string,
  keep: Keep,
  active: boolean
) {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const setup = usePikaSetup()
  const { now, noteFailure } = setup
  const voice = useSteadyVoice()
  const topic = { planId, topicId }
  const env: VivaEnv = {
    live: () => liveOf(now()),
    callLive: (link, said, watch) =>
      callLive(
        (signal) =>
          askForViva(
            link,
            { ...topic, said, language: now().settings.language },
            signal
          ),
        watch,
        OPENER
      ),
    onLiveFail: (link, failure) => {
      // A line that was only lost doesn't rest, or the call couldn't be continued for a minute.
      if (failure.reason !== "busy") noteFailure("live", link, failure)
    },
    ready: voice.begin,
    speak: voice.say,
    quiet: voice.stop,
    listen: (watch) =>
      listen(
        {
          links: usableLinks(now(), "listen"),
          language: now().settings.language,
          thinking: true,
          onFail: (link, failure) => noteFailure("listen", link, failure),
        },
        watch
      ),
    ask: (said) =>
      learningPost<VivaQuestion>("topics", {
        action: "viva-question",
        ...topic,
        said,
      }),
    async mark(said) {
      const { plan, report } = await learningPost<{
        plan: LearningPlan
        report: VivaReport
      }>("topics", { action: "viva-report", ...topic, said, today })
      keep(plan)
      queryClient.setQueryData(
        trpc.learning.content.queryKey(topic),
        (old) =>
          old && {
            ...old,
            vivas: [...old.vivas, report].slice(-VIVA.kept),
          }
      )
      return report
    },
    hush: hushMusic,
  }
  const [viva] = useState(() => vivaOf(planId, topicId, env))
  useEffect(() => viva.turnTo(env))
  const state = useSyncExternalStore(viva.subscribe, viva.state, () => START)

  // Nobody should be listened to by a call they can't see.
  useEffect(() => {
    if (!active) viva.hold()
  }, [active, viva])
  useEffect(() => () => viva.hold(), [viva])
  // There is one Pika: talking to it in its own panel puts this on hold.
  const { phase } = usePikaState()
  useEffect(() => {
    if (phase !== "idle")
      viva.hold("You talked to me somewhere else, so this call is on hold.")
  }, [phase, viva])

  /** Browsers only allow sound that starts from a click. */
  const pressed = () => {
    stopPika()
    audioContext()
  }
  return {
    viva: {
      ...viva,
      start() {
        pressed()
        viva.start()
      },
      resume(plain?: boolean) {
        pressed()
        viva.resume(plain)
      },
    },
    state,
    /** Why the voice changed. */
    note: voice.note,
    loading: setup.loading,
    liveOn: setup.settings.live.on,
    voiceName: voiceName(setup),
    canHear:
      usableLinks(setup, "live").length > 0 ||
      usableLinks(setup, "listen").length > 0,
  }
}
