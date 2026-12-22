import z from "zod"
import { isPlausibleToday } from "@/features/learning/lib/dates"
import { learningRoute } from "@/features/learning/server/route"
import { saveWatch } from "@/features/learning/server/videos"
import { YOUTUBE_ID } from "@/features/youtube/config"

const id = z.string().min(1).max(64)
/** A place or length in a video, in seconds. */
const time = z.number().min(0).max(86_400)

const report = z.object({
  planId: id,
  topicId: id,
  videoId: z.string().regex(YOUTUBE_ID),
  round: z.number().int().min(0),
  position: time,
  duration: time,
  ranges: z.array(z.tuple([time, time])).max(500),
  seconds: z.number().min(0).max(600),
  today: z
    .string()
    .refine((day) => isPlausibleToday(day), "Check the date on your device."),
})

/**
 * Saves how far a video has been watched. A route of its own, not tRPC, so the last report can be sent with
 * `keepalive` while the page is closing.
 */
export const POST = learningRoute(report, saveWatch)
