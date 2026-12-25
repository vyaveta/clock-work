/** The day and the time where the person is, as their own device shows them. */
import { localDay } from "@/features/learning/lib/dates"

export type Clock = {
  today: string
  /** "17:05" */
  time: string
}

export function clockHere(now = new Date()): Clock {
  const [hour, minute] = [now.getHours(), now.getMinutes()].map((value) =>
    String(value).padStart(2, "0")
  )
  return { today: localDay(now), time: `${hour}:${minute}` }
}
