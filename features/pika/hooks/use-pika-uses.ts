"use client"

import { chainFor } from "../lib/chain"
import type { Job } from "../services"
import { slotsFor, usePikaSetup } from "./use-pika-setup"

const DOES: Record<Job, string> = {
  think: "think",
  listen: "listen",
  speak: "speak",
  live: "talk live",
}

/** What Pika does with a saved key, like ["think", "speak"]. Empty when it doesn't use it. */
export function usePikaUses(credentialId: string): string[] {
  const { settings, keys, statuses } = usePikaSetup()
  return (Object.keys(DOES) as Job[])
    .filter((job) =>
      chainFor(job, slotsFor(settings, job), { keys, statuses }).some(
        (link) => link.key?.id === credentialId
      )
    )
    .map((job) => DOES[job])
}
