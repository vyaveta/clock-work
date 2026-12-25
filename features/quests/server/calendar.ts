import "server-only"
import { createHash, randomBytes } from "node:crypto"
import { appUrl } from "@/features/assets/server/public-link"
import {
  createEvent,
  deleteEvent,
  updateEvent,
} from "@/features/executions/components/google-calendar/calendar-api"
import {
  instantOf,
  type When,
} from "@/features/executions/components/google-calendar/time"
import { CALENDAR_SCOPE } from "@/features/executions/components/google-sheets/scope"
import { getGoogleAccessToken } from "@/features/google/access-token"
import {
  calendarEntries,
  repeatRule,
  type CalendarEntry,
} from "../lib/calendar"
import { QUESTS_PAGE } from "../options"
import type { InCalendar, Quest, Settings } from "../types"
import { atHome } from "./home"
import * as library from "./library"

/** Keeps the days of a quest in the person's Google Calendar, one event for each, and up to date as they change. */

const CONNECT = "Connect Google Calendar first."
/** Calls to Google at once, for one quest. */
const AT_ONCE = 4
/** An event that was deleted in Google Calendar. The person didn't want it, so it isn't made again. */
const REMOVED = "removed"

const tokenFor = (userId: string) =>
  getGoogleAccessToken(userId, CALENDAR_SCOPE, CONNECT)

/** A quest's place in the calendar, still without events. */
export const newPlace = (
  { calendar }: Pick<Settings, "calendar">,
  zone: string
): InCalendar => ({
  calendarId: calendar?.id ?? "primary",
  zone,
  key: randomBytes(12).toString("hex"),
  events: {},
  problem: null,
})

/** The same for the same step, so an event that is sent twice is still one. Google takes the digits 0-9 and a-v. */
const eventIdOf = (key: string, item: string) =>
  createHash("sha256").update(`${key} ${item}`).digest("hex").slice(0, 40)

const markOf = (entry: CalendarEntry) =>
  createHash("sha256").update(JSON.stringify(entry)).digest("hex").slice(0, 16)

function timesOf({ day, time, minutes }: CalendarEntry, zone: string) {
  if (!time)
    return {
      span: { allDay: true as const, first: day, last: day },
      start: { allDay: true, date: day } satisfies When,
      end: { allDay: true, date: day } satisfies When,
    }
  const [hour, minute] = time.split(":").map(Number)
  const from = instantOf(day, hour, minute, 0, zone)
  const to = from + minutes * 60_000
  return {
    span: { allDay: false as const, from, to },
    start: { allDay: false, at: from } satisfies When,
    end: { allDay: false, at: to } satisfies When,
  }
}

const messageOf = (error: unknown) =>
  (error instanceof Error && error.message
    ? error.message
    : "Could not reach Google Calendar."
  )
    // Written for a workflow, where Google is connected in the settings of a step.
    .replace(
      /Open the step(,| and) connect Google again/,
      "Connect Google again"
    )

async function inTurns<T>(items: T[], work: (item: T) => Promise<void>) {
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(AT_ONCE, items.length) }, async () => {
      while (next < items.length) await work(items[next++])
    })
  )
}

/** Makes the calendar show what the quest says now. Gives back what it has then, or null when nothing was different. */
async function send(
  userId: string,
  quest: Quest,
  place: InCalendar
): Promise<InCalendar | null> {
  const wanted = calendarEntries(quest)
  const items = new Set(wanted.map(({ item }) => item))
  const changed = wanted.filter((entry) => {
    const known = place.events[entry.item]
    return !known || (known.sent !== REMOVED && known.sent !== markOf(entry))
  })
  const gone = Object.entries(place.events).filter(([item]) => !items.has(item))
  if (!changed.length && !gone.length && !place.problem) return null

  const events = { ...place.events }
  let { key } = place
  let problem: string | null = null
  try {
    const token = await tokenFor(userId)
    const { calendarId, zone } = place
    const site = appUrl()
    const link = site ? `${site}${QUESTS_PAGE}?quest=${quest.id}` : ""
    await inTurns(changed, async (entry) => {
      const rule = repeatRule(entry)
      const input = {
        calendarId,
        zone,
        title: entry.title,
        location: "",
        description: [entry.about, link].filter(Boolean).join("\n\n"),
        guests: [],
        notify: false,
        meet: false,
        ...(rule ? { recurrence: [rule] } : {}),
      }
      const { span, start, end } = timesOf(entry, zone)
      const known = place.events[entry.item]
      try {
        const eventId = known?.id ?? eventIdOf(key, entry.item)
        if (known) await updateEvent(token, { ...input, eventId, start, end })
        else await createEvent(token, { ...input, eventId, span })
        events[entry.item] = { id: eventId, sent: markOf(entry) }
      } catch (error) {
        const message = messageOf(error)
        if (
          known &&
          /has been deleted|could not find that event/i.test(message)
        )
          events[entry.item] = { id: known.id, sent: REMOVED }
        else problem ??= message
      }
    })
    await inTurns(gone, async ([item, { id, sent }]) => {
      try {
        if (sent !== REMOVED)
          await deleteEvent(token, { calendarId, eventId: id, notify: false })
        delete events[item]
        // The id of a deleted event can't be used again, should this step get a day once more.
        key = randomBytes(12).toString("hex")
      } catch (error) {
        const message = messageOf(error)
        if (/could not find/i.test(message)) delete events[item]
        else problem ??= message
      }
    })
  } catch (error) {
    problem = messageOf(error)
  }
  const now = { ...place, key, events, problem }
  return JSON.stringify(now) === JSON.stringify(place) ? null : now
}

/** The same place once more, for someone who wants back what they deleted in their calendar. */
export function freshPlace(place: InCalendar): InCalendar {
  const kept = Object.entries(place.events).filter(
    ([, { sent }]) => sent !== REMOVED
  )
  return kept.length === Object.keys(place.events).length
    ? place
    : {
        ...place,
        key: randomBytes(12).toString("hex"),
        events: Object.fromEntries(kept),
      }
}

/** Brings the calendar up to date with a quest, and notes in the quest which events it has. */
export async function syncCalendar(
  userId: string,
  id: string
): Promise<Quest | null> {
  const found = await atHome(userId, (database) =>
    library.findQuest(database, userId, id)
  )
  if (!found) return null
  const place = found.quest.calendar
  if (!place) return found.quest
  const calendar = await send(userId, found.quest, place)
  if (!calendar) return found.quest
  // It can have been changed while Google was asked. Only what is in the calendar is noted.
  return atHome(userId, async (database) => {
    for (let attempt = 0; attempt < 5; attempt++) {
      const now = await library.findQuest(database, userId, id)
      if (!now?.quest.calendar) return now?.quest ?? null
      const quest: Quest = {
        ...now.quest,
        calendar: {
          ...calendar,
          events: { ...now.quest.calendar.events, ...calendar.events },
        },
      }
      for (const item of Object.keys(quest.calendar!.events))
        if (!(item in calendar.events) && item in place.events)
          delete quest.calendar!.events[item]
      const nothing = { earned: [], taken: [] }
      if (
        await library.saveQuest(database, userId, quest, now.version, nothing)
      )
        return quest
    }
    return null
  })
}

/** Takes all events of a quest out of the calendar. Those that are gone already are fine. */
export async function clearCalendar(
  userId: string,
  { calendarId, events }: InCalendar
): Promise<{ problem: string | null }> {
  const left = Object.values(events).filter(({ sent }) => sent !== REMOVED)
  if (!left.length) return { problem: null }
  let problem: string | null = null
  try {
    const token = await tokenFor(userId)
    await inTurns(left, async ({ id }) => {
      try {
        await deleteEvent(token, { calendarId, eventId: id, notify: false })
      } catch (error) {
        const message = messageOf(error)
        if (!/could not find/i.test(message)) problem ??= message
      }
    })
  } catch (error) {
    problem = messageOf(error)
  }
  return { problem }
}
