import "server-only"
import { pushDevices } from "@/features/notifications/server/devices"
import prisma from "@/lib/db"
import { choiceOf, listDevices, picks } from "../lib/devices"
import type { DeviceChoice } from "../types"
import { changeHome, findHome } from "./home"

/** Someone's devices: where they are signed in, where push is turned on, and which of them get reminders. */

const signInsOf = (userId: string) =>
  prisma.session.findMany({
    where: { userId, expiresAt: { gt: new Date() } },
    orderBy: { updatedAt: "desc" },
    take: 50,
    select: { id: true, userAgent: true, updatedAt: true },
  })

export async function devicesOf(userId: string, current: string) {
  const [home, signIns, push] = await Promise.all([
    findHome(userId),
    signInsOf(userId),
    pushDevices(userId),
  ])
  const choice = home?.devices
  return {
    devices: listDevices(signIns, push, choice, current),
    /** What they decided: every device, some of them, or nothing yet. */
    choice: choice ? (choice.all ? ("all" as const) : ("some" as const)) : null,
  }
}

export async function chooseDevices(
  userId: string,
  wanted: Pick<DeviceChoice, "all" | "sessions" | "subscriptions">
) {
  const [signIns, push] = await Promise.all([
    signInsOf(userId),
    pushDevices(userId),
  ])
  await changeHome(userId, { devices: choiceOf(wanted, signIns, push) })
}

/** Which push addresses a reminder goes to. Null: all of them. With none at all, it is only in the app. */
export async function reminderDevices(
  userId: string,
  choice: DeviceChoice | undefined
): Promise<string[] | null> {
  if (!choice || choice.all) return null
  return (await pushDevices(userId))
    .filter(({ id, sessionId }) =>
      picks(choice, { session: sessionId, subscription: id })
    )
    .map(({ id }) => id)
}
