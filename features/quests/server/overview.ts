import "server-only"
import prisma from "@/lib/db"
import { placeOf, settingsOf } from "./home"

let ready = false

/** Whether the app's database can keep a quest reminder yet: it has to be updated once. */
async function canRemind() {
  if (ready) return true
  try {
    const found = await prisma.$queryRaw<unknown[]>`
      SELECT 1 FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
      WHERE t.typname = 'NotificationType' AND e.enumlabel = 'QUEST_REMINDER' LIMIT 1`
    ready = found.length > 0
    return ready
  } catch {
    // Not a reason to say that something is missing.
    return true
  }
}

export async function questsOverview(userId: string) {
  const [{ home, place, databases }, canBeReminded] = await Promise.all([
    placeOf(userId),
    canRemind(),
  ])
  return {
    place,
    /** Whether there is anything in it: the page was opened with this database before. */
    isUsed: home?.database !== undefined,
    databases,
    settings: settingsOf(home),
    /** Why there are no reminders at the moment. */
    problem: home?.problem ?? null,
    canRemind: canBeReminded,
  }
}
export type QuestsOverview = Awaited<ReturnType<typeof questsOverview>>
