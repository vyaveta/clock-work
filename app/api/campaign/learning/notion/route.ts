import z from "zod"
import { isPlausibleToday } from "@/features/learning/lib/dates"
import { connectNotion, syncNotion } from "@/features/learning/server/notion"
import { learningRoute } from "@/features/learning/server/route"

// Writing a plan into Notion is many small requests, about three a second.
export const maxDuration = 60

const id = z.string().min(1).max(64)

const request = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("connect"),
    planId: id,
    credentialId: id,
    page: z.string().trim().min(1, "Paste a link to a Notion page.").max(500),
  }),
  z.object({
    action: z.literal("sync"),
    planId: id,
    today: z
      .string()
      .refine((day) => isPlausibleToday(day), "Check the date on your device."),
  }),
])

/** Makes a plan's Notion database, or does one round of syncing with it. */
export const POST = learningRoute(request, async (userId, input) =>
  input.action === "connect"
    ? {
        plan: await connectNotion(
          userId,
          input.planId,
          input.credentialId,
          input.page
        ),
      }
    : syncNotion(userId, input.planId, input.today)
)
