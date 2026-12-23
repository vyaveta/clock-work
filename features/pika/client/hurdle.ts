/** Whether a service can be used here and now, and what stands in the way if it can't. */
import { CREDENTIAL_TYPES } from "@/features/credentials/credential-types"
import { REST_WHY, whenBack, type Link } from "../lib/chain"
import type { Job } from "../services"
import { canHear, canSpeak, isSilent } from "./browser-voice"
import { hasKokoro } from "./kokoro"
import { canTalkLive } from "./live"

export type Hurdle = {
  kind: "key" | "model" | "resting" | "download" | "silent" | "here"
  /** In a few words, for the person. */
  text: string
}

/** The language someone talks in: the one they picked, else their browser's. */
export const spokenLanguage = (chosen: string) => chosen || navigator.language

export const speaksEnglish = (chosen: string) =>
  /^en\b/i.test(spokenLanguage(chosen))

export function hurdleOf(
  job: Job,
  { service, slot, problem }: Link,
  language: string
): Hurdle | null {
  if (problem?.kind === "no key")
    return {
      kind: "key",
      text: `Needs a key: ${CREDENTIAL_TYPES[service.credential!].label}`,
    }
  if (service.models && !service.models.length && !slot.model)
    return { kind: "model", text: "Pick a model for it" }
  if (problem)
    return {
      kind: "resting",
      text: `${REST_WHY[problem.reason] ?? "Resting"}. Back ${whenBack(problem.until)}`,
    }
  if (job === "speak" && service.english && !speaksEnglish(language))
    return { kind: "here", text: "Only speaks English" }
  if (job === "live" && !canTalkLive())
    return {
      kind: "here",
      text: "This browser can't have a live conversation",
    }
  if (service.id === "kokoro" && !hasKokoro())
    return { kind: "download", text: "Not on this device yet" }
  if (service.id === "browser") {
    if (job === "listen" && !canHear())
      return { kind: "here", text: "This browser can't turn speech into text" }
    if (job === "speak" && !canSpeak())
      return { kind: "here", text: "This browser has no voices" }
    if (job === "speak" && isSilent())
      return {
        kind: "silent",
        text: "It made no sound just now, so Pika skips it for a few minutes",
      }
  }
  return null
}
