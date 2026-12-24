"use client"

import { useVoice } from "../hooks/use-voice"
import type { Language } from "../lib/catalog"

/** How a device gets a voice for a language, as its maker calls things. */
function howTo() {
  const agent = navigator.userAgent
  if (/android/i.test(agent))
    return "In your phone's settings, open Text-to-speech, choose Speech Services by Google, and install the language there."
  if (/iphone|ipad|macintosh/i.test(agent))
    return "In your device's settings, open Accessibility, then Spoken Content, then Voices, and download one."
  if (/windows/i.test(agent))
    return "Microsoft Edge has natural voices for most languages, with nothing to install. Or add one in Windows under Time & language, then Speech."
  return "Chrome and Edge have voices for most languages, with nothing to install."
}

/** Shown when nothing here could say a word aloud. */
export function MuteNote({ language }: { language: Language }) {
  const { mute } = useVoice()
  if (!mute) return null
  return (
    <p
      role="status"
      className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground"
    >
      Your device has no voice for {language.name}. {howTo()}
    </p>
  )
}
