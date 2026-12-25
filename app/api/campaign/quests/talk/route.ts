import z from "zod"
import { isPlausibleToday } from "@/features/learning/lib/dates"
import { learningRoute } from "@/features/learning/server/route"
import { timeShape } from "@/features/quests/lib/draft"
import { LIMITS } from "@/features/quests/options"
import { talk } from "@/features/quests/server/talk"

// An AI on a free plan can take its time, and the next one is asked when it fails.
export const maxDuration = 60

/** One thing said to Pika about their life, and what it answers. */
export const POST = learningRoute(
  z.object({
    today: z
      .string()
      .refine(isPlausibleToday, "Check the date and time of your device."),
    time: timeShape,
    text: z
      .string()
      .trim()
      .min(1, "Write something first.")
      .max(
        LIMITS.message,
        `Use at most ${LIMITS.message} characters at a time.`
      ),
  }),
  talk
)
