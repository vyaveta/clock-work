"use client"

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react"
import { hushMusic } from "@/features/music/components/music-player"
import { audioContext } from "@/features/pika/client/audio"
import {
  canSpeak,
  deviceVoices,
  isSilent,
  onDeviceVoices,
  sayInBrowser,
} from "@/features/pika/client/browser-voice"
import { hurdleOf } from "@/features/pika/client/hurdle"
import { stopPika, usePikaState } from "@/features/pika/client/session"
import { speak } from "@/features/pika/client/speak"
import { usePikaSetup, type Setup } from "@/features/pika/hooks/use-pika-setup"
import { chainFor, type Link } from "@/features/pika/lib/chain"
import {
  createVoice,
  playRecording,
  START,
  type Utterance,
} from "../client/voice"
import type { Language } from "../lib/catalog"
import { googleVoice, sayable, voicesOf } from "../lib/voices"
import type { StudyCard } from "../types"

/* The voice someone picked for a language belongs to their device, so it is kept there. */

const nameOf = (language: string) => `language-voice:${language}`
const changed = new Set<() => void>()

function chosenVoice(language: string): string {
  try {
    return localStorage.getItem(nameOf(language)) ?? ""
  } catch {
    return ""
  }
}
export function chooseVoice(language: string, voice: string) {
  try {
    if (voice) localStorage.setItem(nameOf(language), voice)
    else localStorage.removeItem(nameOf(language))
  } catch {
    // It counts for this visit only.
  }
  changed.forEach((listener) => listener())
}

const usable = (language: Language) => {
  const voices = voicesOf(deviceVoices(), language.speech)
  const chosen = chosenVoice(language.id)
  return voices.find(({ voiceURI }) => voiceURI === chosen) ?? voices[0]
}

/** The device's voices for a language, and the one that is used. Undefined until the browser has told. */
export function useDeviceVoices(language: Language) {
  // The browser makes a new list every time, so only its names are compared.
  const known = useSyncExternalStore(
    useCallback((listener: () => void) => {
      const forget = onDeviceVoices(listener)
      changed.add(listener)
      return () => {
        forget()
        changed.delete(listener)
      }
    }, []),
    () =>
      `${chosenVoice(language.id)}|${deviceVoices().map((voice) => voice.voiceURI)}`,
    () => null
  )
  return useMemo(
    () =>
      known === null
        ? undefined
        : {
            voices: voicesOf(deviceVoices(), language.speech),
            used: usable(language),
          },
    [known, language]
  )
}

/** Some browsers only know their voices a moment after they were asked. */
const voicesReady = () =>
  new Promise<void>((resolve) => {
    if (!canSpeak() || deviceVoices().length) return resolve()
    const done = () => {
      clearTimeout(waiting)
      forget()
      resolve()
    }
    const waiting = setTimeout(done, 1200)
    const forget = onDeviceVoices(done)
  })

/** The services set up for Pika that can speak a language, each with a voice that does. */
export const speakers = ({ settings, keys, statuses }: Setup, speech: string) =>
  chainFor("speak", settings.speak, { keys, statuses }).flatMap(
    (link): Link[] => {
      if (link.service.id === "browser" || hurdleOf("speak", link, speech))
        return []
      if (link.service.id !== "google") return [link]
      const voice = googleVoice(speech)
      return voice ? [{ ...link, slot: { ...link.slot, voice } }] : []
    }
  )

type Tools = {
  /** Says a text, slowly if the person set it so. */
  say: (utterance: Utterance) => Promise<boolean>
  /** Says a word, by a recording if there is one. */
  sayWord: (
    card: Pick<StudyCard, "word" | "recording">,
    options?: { slow?: boolean }
  ) => Promise<boolean>
  stop: () => void
  /** What is being said. */
  saying: string | null
  /** The last time, nothing could say it. */
  mute: boolean
}

const Voice = createContext<Tools | null>(null)

/** One voice for everything on a language's page. */
export function VoiceProvider({
  language,
  slow,
  children,
}: {
  language: Language
  slow: boolean
  children: ReactNode
}) {
  const { now, noteFailure } = usePikaSetup()
  const [voice] = useState(() =>
    createVoice({
      play: playRecording,
      device: async () => {
        await voicesReady()
        const chosen = usable(language)
        return chosen && !isSilent()
          ? (text, speed, signal) =>
              sayInBrowser(text, {
                voice: chosen.voiceURI,
                language: language.speech,
                speed,
                signal,
              })
          : null
      },
      async service(text, speed, signal) {
        const links = speakers(now(), language.speech)
        if (!links.length) return false
        let said = true
        const saying = speak(text, {
          links,
          language: language.speech,
          speed,
          onFail(link, failure, next) {
            // One that only can't say this has nothing to rest from.
            if (["quota", "key", "busy"].includes(failure.reason))
              noteFailure("speak", link, failure)
            if (!next) said = false
          },
        })
        signal.addEventListener("abort", saying.stop)
        await saying.done
        return said
      },
      hush: hushMusic,
      alone: stopPika,
    })
  )
  const { saying, mute } = useSyncExternalStore(
    voice.subscribe,
    voice.state,
    () => START
  )

  useEffect(() => () => voice.stop(), [voice])

  // Pika was asked something in its panel, so this has to be quiet.
  const { phase } = usePikaState()
  useEffect(() => {
    if (phase !== "idle") voice.stop()
  }, [phase, voice])

  const tools = useMemo((): Tools => {
    const say = (utterance: Utterance) => {
      // Browsers only allow sound that starts from a click or a key.
      audioContext()
      return voice.say({ slow, ...utterance })
    }
    return {
      say,
      sayWord: ({ word, recording }, options) =>
        say({ text: sayable(word, language), recording, ...options }),
      stop: voice.stop,
      saying,
      mute,
    }
  }, [voice, slow, language, saying, mute])

  return <Voice value={tools}>{children}</Voice>
}

export function useVoice(): Tools {
  const tools = useContext(Voice)
  if (!tools) throw new Error("useVoice needs a VoiceProvider above it.")
  return tools
}
