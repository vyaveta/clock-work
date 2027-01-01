import { serve } from "@/features/money/api/route"

// The owner's database can take a few seconds to wake up.
export const maxDuration = 60

/** The API for other apps. What it can do is in features/money/api/endpoints.ts, and under Admin, API. */
export {
  serve as GET,
  serve as POST,
  serve as PATCH,
  serve as DELETE,
  serve as PUT,
}
