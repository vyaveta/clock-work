import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  asksToConnect,
  calendarEntries,
  questCalendar,
  repeatRule,
} from "./lib/calendar"
import { emptyDraft } from "./lib/draft"
import { newQuest, tick } from "./lib/quest"
import type { Quest, QuestDraft } from "./types"

const TODAY = "2026-12-24" // a Thursday

let ids = 0
const make = (draft: Partial<QuestDraft>): Quest =>
  newQuest(
    { ...emptyDraft(draft.kind), title: "Quest", ...draft },
    { id: `q${++ids}`, today: TODAY, now: "", newId: () => `s${++ids}` }
  )
const step = (
  title: string,
  due: string | null = null,
  time: string | null = null,
  minutes: number | null = null
) => ({ title, due, time, minutes })
const seen = (quest: Quest) =>
  calendarEntries(quest).map(({ title, day, time, minutes }) => [
    title,
    day,
    time,
    minutes,
  ])

describe("a quest in the calendar", () => {
  const licence = make({
    title: "Licence",
    due: "2027-01-31",
    steps: [
      step("Papers", TODAY),
      step("Test", "2026-12-28", "10:00", 90),
      step("Photo"),
    ],
  })

  it("has an entry for each step with a day, and one for the end", () => {
    assert.deepEqual(seen(licence), [
      ["Papers", TODAY, null, 30],
      ["Test", "2026-12-28", "10:00", 90],
      ["Finish: Licence", "2027-01-31", null, 30],
    ])
    assert.deepEqual(seen(make({ title: "Call mom", due: TODAY })), [
      ["Call mom", TODAY, null, 30],
    ])
  })

  it("shows what was done, and leaves out what is paused", () => {
    const { quest } = tick(licence, licence.steps[0].id, true, TODAY)!
    assert.equal(seen(quest)[0][0], "✓ Papers")
    assert.deepEqual(seen({ ...quest, status: "paused" }), [
      ["✓ Papers", TODAY, null, 30],
    ])
  })

  it("knows when connecting Google once more helps", () => {
    assert.ok(
      asksToConnect(
        "Google was not allowed to use your calendar. Connect Google again and tick the calendar boxes."
      )
    )
    assert.ok(asksToConnect("Connect Google Calendar first."))
    assert.ok(!asksToConnect("Google Calendar is busy. Try again in a minute."))
  })

  it("repeats a routine from the first day it comes round", () => {
    const gym = (days: number[], more = {}) =>
      make({
        title: "Gym",
        kind: "routine",
        routine: { days, time: "18:00", minutes: 45, until: null, ...more },
      })
    const [entry] = calendarEntries(gym([1, 3]))
    assert.equal(entry.day, "2026-12-28")
    assert.equal(repeatRule(entry), "RRULE:FREQ=WEEKLY;BYDAY=MO,WE")
    assert.equal(
      repeatRule(calendarEntries(gym([0, 1, 2, 3, 4, 5, 6]))[0]),
      "RRULE:FREQ=DAILY"
    )
    assert.equal(
      repeatRule(calendarEntries(gym([1], { until: "2027-01-31" }))[0]),
      "RRULE:FREQ=WEEKLY;BYDAY=MO;UNTIL=20270131T235959Z"
    )
    assert.equal(
      repeatRule(
        calendarEntries(gym([1], { until: "2027-01-31", time: null }))[0]
      ),
      "RRULE:FREQ=WEEKLY;BYDAY=MO;UNTIL=20270131"
    )
    assert.deepEqual(calendarEntries(gym([1], { until: "2026-12-25" })), [])
  })

  it("can be a file for any other calendar", () => {
    const file = questCalendar(
      [licence],
      "https://clock.example",
      new Date("2026-12-24T10:00:00Z")
    )
    assert.ok(file.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n"))
    assert.ok(file.endsWith("END:VCALENDAR\r\n"))
    assert.equal(file.match(/BEGIN:VEVENT/g)?.length, 3)
    assert.match(
      file,
      /DTSTART;VALUE=DATE:20261224\r\nDTEND;VALUE=DATE:20261225\r\n/
    )
    assert.match(file, /DTSTART:20261228T100000\r\nDURATION:PT90M\r\n/)
    // A line has at most 75 bytes, as calendars ask for.
    assert.ok(file.split("\r\n").every((line) => Buffer.byteLength(line) <= 75))
    const unfolded = file.replace(/\r\n[ \t]/g, "")
    assert.match(
      unfolded,
      new RegExp(
        `https://clock\\.example/campaigns/quests\\?quest=${licence.id}`
      )
    )
  })
})
