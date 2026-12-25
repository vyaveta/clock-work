import { realtime, staticSchema } from "inngest"
import type { WakeReason } from "@/features/computers/protocol"

/** One channel for each computer someone connected, which only that computer can listen to. */
export const computerChannel = realtime.channel({
  name: ({ id }: { id: string }) => `computer:${id}`,
  topics: {
    wake: { schema: staticSchema<{ reason: WakeReason }>() },
  },
})
