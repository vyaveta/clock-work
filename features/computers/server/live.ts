import "server-only"
import { computerChannel } from "@/inngest/channels/computer"
import { inngest } from "@/inngest/client"
import type { WakeReason } from "../protocol"

/**
 * Sends a computer a message, which it answers by asking for work. Messages aren't kept: a computer that isn't
 * listening right now misses this one and asks by itself later. That is why this never fails.
 */
export async function tell(computerId: string, reason: WakeReason) {
  try {
    await inngest.realtime.publish(computerChannel({ id: computerId }).wake, {
      reason,
    })
  } catch (error) {
    console.error("Could not send a computer a message", error)
  }
}

/**
 * The address a computer listens at. The token in it lasts a minute, which is only needed to connect, and it opens
 * this computer's channel and no other.
 */
export async function listeningAddress(computerId: string) {
  const { key } = await inngest.realtime.token({
    channel: computerChannel({ id: computerId }),
    topics: ["wake"],
  })
  if (!key) throw new Error("Inngest gave no token to listen with")
  const url = new URL("/v1/realtime/connect", inngest.apiBaseUrl)
  url.protocol = url.protocol === "http:" ? "ws:" : "wss:"
  url.searchParams.set("token", key)
  return url.toString()
}
