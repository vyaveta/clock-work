import "server-only"
import { readDetails } from "@/features/credentials/credential-types"
import prisma from "@/lib/db"
import type { SavedKey, Status } from "../lib/chain"
import { SERVICES } from "../services"
import { loadSettings, loadStatuses } from "./state"

/** The kinds of saved key some service of Pika's runs on. */
const KEY_TYPES = new Set(
  Object.values(SERVICES).flatMap((services) =>
    services.flatMap(({ credential }) => (credential ? [credential] : []))
  )
)

/** How an account has set up Pika, the keys it could use, and which services are resting. */
export async function loadSetup(userId: string) {
  const [{ settings, ready }, saved, statuses] = await Promise.all([
    loadSettings(userId),
    // Sorted out below and not by the database, which may not know the newest kinds of key yet.
    prisma.credential.findMany({
      where: { userId },
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        name: true,
        type: true,
        details: true,
        updatedAt: true,
      },
    }),
    loadStatuses(userId),
  ])
  const changed = new Map(saved.map((key) => [key.id, key.updatedAt]))
  return {
    settings,
    /** False until the app's database has Pika's tables: it works, but its settings can't be kept. */
    ready,
    keys: saved
      .filter(({ type }) => KEY_TYPES.has(type))
      .map(
        ({ id, name, type, details }): SavedKey => ({
          id,
          name,
          type,
          hint: readDetails(details).hint ?? "",
        })
      ),
    statuses: statuses.map(({ since, ...status }): Status => {
      const key = status.credentialId && changed.get(status.credentialId)
      // The key was changed after it was refused, so it deserves another try.
      return key && key > since
        ? { ...status, restingUntil: null, reason: null }
        : status
    }),
  }
}
