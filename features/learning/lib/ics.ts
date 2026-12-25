/**
 * The study plan as a calendar file (iCalendar), for any calendar app: a daily study block with a reminder, and an
 * all-day entry on the day each module should be finished. Times are "floating", so they mean the same clock time
 * wherever the calendar is. Pure.
 */

export type CalendarPlan = {
  /** Keeps entries of one plan apart from another's, and re-imports from doubling up. */
  planId: string
  title: string
  /** "19:00". */
  time: string
  dailyMinutes: number
  /** First and last day of the daily block. */
  from: string
  until: string
  milestones: { title: string; date: string }[]
}

export const escapeText = (text: string) =>
  text
    .replace(/\\/g, "\\\\")
    .replace(/([,;])/g, "\\$1")
    .replace(/\r?\n/g, "\\n")

/** Lines longer than 75 bytes are continued with a leading space. */
export function fold(line: string) {
  const encoder = new TextEncoder()
  const parts: string[] = []
  let part = ""
  for (const character of line) {
    const limit = parts.length ? 74 : 75
    if (encoder.encode(part + character).length > limit) {
      parts.push(part)
      part = ""
    }
    part += character
  }
  parts.push(part)
  return parts.join("\r\n ")
}

const compact = (day: string) => day.replaceAll("-", "")

export function studyCalendar(plan: CalendarPlan, now = new Date()) {
  const stamp = now.toISOString().replace(/[-:]|\.\d{3}/g, "")
  const [hours, minutes] = plan.time.split(":").map(Number)
  const length = Math.max(10, Math.min(8 * 60, Math.round(plan.dailyMinutes)))
  const clock = `${String(hours).padStart(2, "0")}${String(minutes).padStart(2, "0")}00`
  const title = escapeText(plan.title)

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Clock Work//Learning//EN",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:study-${plan.planId}@clock-work`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${compact(plan.from)}T${clock}`,
    `DURATION:PT${length}M`,
    `RRULE:FREQ=DAILY;UNTIL=${compact(plan.until)}T235959`,
    `SUMMARY:Study: ${title}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "TRIGGER:-PT10M",
    `DESCRIPTION:Study: ${title}`,
    "END:VALARM",
    "END:VEVENT",
  ]
  plan.milestones.forEach((milestone, index) => {
    const next = new Date(`${milestone.date}T00:00:00Z`)
    next.setUTCDate(next.getUTCDate() + 1)
    lines.push(
      "BEGIN:VEVENT",
      `UID:module-${index + 1}-${plan.planId}@clock-work`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compact(milestone.date)}`,
      `DTEND;VALUE=DATE:${compact(next.toISOString().slice(0, 10))}`,
      `SUMMARY:${escapeText(`Finish: ${milestone.title}`)}`,
      `DESCRIPTION:${title}`,
      "END:VEVENT"
    )
  })
  lines.push("END:VCALENDAR")
  return `${lines.map(fold).join("\r\n")}\r\n`
}
