import "server-only"
import prisma from "@/lib/db"
import type { InputJsonValue } from "@/lib/generated/prisma/internal/prismaNamespace"
import { isMissingTable as isMissing } from "@/lib/missing-table"
import {
  fail,
  nextPacificMonth,
  pacificMonth,
  restFor,
  type Failure,
  type Reason,
  type Status,
} from "../lib/chain"
import {
  GOOGLE_CAP,
  googleFreeCharacters,
  serviceFor,
  type Job,
  type ServiceId,
} from "../services"
import { readSettings, type PikaSettings } from "../settings"

/**
 * What is remembered about Pika for each account: how it is set up, and which services are resting. Everything but the
 * count of paid-for characters does without: while the tables aren't there yet, Pika runs on its defaults.
 */

export async function loadSettings(
  userId: string
): Promise<{ settings: PikaSettings; ready: boolean }> {
  try {
    const row = await prisma.pikaSettings.findUnique({ where: { userId } })
    return { settings: readSettings(row?.settings), ready: true }
  } catch (error) {
    if (!isMissing(error)) throw error
    return { settings: readSettings(null), ready: false }
  }
}

/** False when the tables aren't there yet. */
export async function storeSettings(userId: string, settings: PikaSettings) {
  const value = settings as unknown as InputJsonValue
  try {
    await prisma.pikaSettings.upsert({
      where: { userId },
      create: { userId, settings: value },
      update: { settings: value },
    })
    return true
  } catch (error) {
    if (!isMissing(error)) throw error
    return false
  }
}

/** How each service is doing. `since` tells a rest from before the key was changed, which no longer counts. */
export async function loadStatuses(
  userId: string
): Promise<(Status & { since: Date })[]> {
  try {
    const rows = await prisma.pikaService.findMany({ where: { userId } })
    const month = pacificMonth()
    return rows.flatMap((row) => {
      const service = serviceFor(row.job as Job, row.service)
      if (!service) return []
      return [
        {
          job: row.job as Job,
          service: service.id,
          credentialId: row.credentialId,
          restingUntil: row.restingUntil?.toISOString() ?? null,
          reason: row.reason as Reason | null,
          characters: row.month === month ? row.characters : 0,
          since: row.updatedAt,
        },
      ]
    })
  } catch (error) {
    if (!isMissing(error)) throw error
    return []
  }
}

/** Passes a service over until it could work again. */
export async function rest(
  userId: string,
  job: Job,
  service: ServiceId,
  credentialId: string | null,
  failure: Failure
) {
  const restingUntil = restFor(failure)
  if (!restingUntil) return
  const state = { credentialId, restingUntil, reason: failure.reason }
  try {
    await prisma.pikaService.upsert({
      where: { userId_job_service: { userId, job, service } },
      create: { userId, job, service, ...state },
      update: state,
    })
  } catch (error) {
    // The browser remembers it for as long as the page is open.
    if (!isMissing(error))
      console.error("Resting a Pika service failed", (error as Error)?.name)
  }
}

/** Uses a service again at once: its key was changed, or the person wants to try. */
export async function wake(userId: string, job: Job, service: ServiceId) {
  try {
    await prisma.pikaService.updateMany({
      where: { userId, job, service, restingUntil: { not: null } },
      data: { restingUntil: null, reason: null },
    })
  } catch (error) {
    if (!isMissing(error)) throw error
  }
}

/**
 * Counts characters before Google speaks them, and refuses the ones that could cost something. Counted and checked in
 * one step, so two replies at the same moment can't both slip past the limit. A failed call still counts: too careful
 * is free.
 */
export async function countGoogleCharacters(
  userId: string,
  voice: string,
  characters: number
) {
  const where = {
    userId,
    job: "speak",
    service: "google",
  }
  const month = pacificMonth()
  const most = Math.floor(googleFreeCharacters(voice) * GOOGLE_CAP)
  let counted: { count: number }
  try {
    await prisma.pikaService.upsert({
      where: { userId_job_service: where },
      create: { ...where, month },
      update: {},
    })
    await prisma.pikaService.updateMany({
      where: { ...where, OR: [{ month: null }, { month: { not: month } }] },
      data: { month, characters: 0 },
    })
    counted = await prisma.pikaService.updateMany({
      where: { ...where, month, characters: { lte: most - characters } },
      // Being asked again means a rest is over.
      data: {
        characters: { increment: characters },
        restingUntil: null,
        reason: null,
      },
    })
  } catch (error) {
    if (!isMissing(error)) throw error
    throw fail(
      "setup",
      "Google's voices wait for this app's next database update, because Pika can't count the free characters without it."
    )
  }
  if (!counted.count)
    throw fail(
      "quota",
      "Pika has used this month's free Google characters, and stops there so that nothing is charged.",
      nextPacificMonth()
    )
}
