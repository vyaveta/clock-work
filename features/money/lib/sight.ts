/**
 * Who reads a picture. Not every AI can see: the service someone chats with reads it when it can, and otherwise the
 * first of their services that has eyes. The browser and the server both use this, so the chat can say beforehand who it
 * will be. Pure.
 */
import { linkFor, type SavedKey, type Status } from "@/features/pika/lib/chain"
import type { PikaSettings } from "@/features/pika/settings"
import type { ProviderId } from "@/features/learning/types"

/** Seen on 1 January 2027: these take pictures on their free plans. */
const FREE_EYES: Partial<Record<ProviderId, string>> = {
  gemini: "gemini-3.1-flash-lite",
  groq: "qwen/qwen3.8-27b",
  openrouter: "openrouter/free",
}
/** Every model that these offer for chatting can see. They are paid, so only ones that are in use are asked. */
const PAID_EYES: ProviderId[] = ["openai", "anthropic"]

/** The service and model someone picked for a chat. */
export type Choice = {
  provider: ProviderId
  credentialId: string
  model: string
}

export type Reader = Choice & { name: string }

export function readersOf(
  {
    settings,
    keys,
    statuses,
  }: { settings: PikaSettings; keys: SavedKey[]; statuses: Status[] },
  chosen: Choice | null
): Reader[] {
  const isChosen = (provider: string) => chosen?.provider === provider
  const slots = [...settings.think].sort(
    (a, b) =>
      Number(isChosen(b.service)) - Number(isChosen(a.service)) ||
      Number(b.on) - Number(a.on)
  )
  return slots.flatMap((slot) => {
    const provider = slot.service as ProviderId
    const free = FREE_EYES[provider]
    const isPaid = PAID_EYES.includes(provider)
    if (!free && !(isPaid && (slot.on || isChosen(provider)))) return []
    const link = linkFor("think", slot, { keys, statuses })
    const credentialId =
      chosen && isChosen(provider) ? chosen.credentialId : link?.key?.id
    if (!link || !credentialId) return []
    // A key that was refused can't read either. One that ran out may have run out for another model only.
    if (
      link.problem?.kind === "resting" &&
      (link.problem.reason === "key" || link.problem.reason === "setup")
    )
      return []
    const own = (isChosen(provider) ? chosen?.model : slot.model) ?? ""
    const model =
      isPaid || (provider === "gemini" && own.startsWith("gemini-"))
        ? own
        : free
    return model
      ? [{ provider, credentialId, model, name: link.service.name }]
      : []
  })
}
