import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { emptyDraft } from "./lib/draft"
import { newQuest, tick } from "./lib/quest"
import {
  FARTHEST_MS,
  nextLook,
  reminderKey,
  remindersBetween,
  reminderText,
  type ReminderTimes,
} from "./lib/reminders"
import type { Quest, QuestDraft } from "./types"

const TODAY = "2026-12-24" // a Thursday
const ZONE = "Asia/Kolkata" // 5:30 ahead
const TIMES: ReminderTimes = {
  zone: ZONE,
  morning: "08:00",
  evening: "20:00",
  timed: true,
}
const at = (day: string, time: string) => Date.parse(`${day}T${time}:00+05:30`)

let ids = 0
const make = (draft: Partial<QuestDraft>, today = TODAY): Quest =>
  newQuest(
    { ...emptyDraft(draft.kind), title: "Quest", ...draft },
    { id: `q${++ids}`, today, now: "", newId: () => `s${++ids}` }
  )
const step = (
  title: string,
  due: string | null,
  time: string | null = null
) => ({ title, due, time, minutes: null })
const said = (
  quests: Quest[],
  from: number,
  until: number,
  times = TIMES,
  streak = { current: 0, today: false }
) =>
  remindersBetween(quests, times, from, until).map((reminder) => {
    const { title, body } = reminderText(reminder, streak)
    return [
      new Date(reminder.at + 5.5 * 3_600_000).toISOString().slice(0, 16),
      title,
      body,
    ]
  })
const DAY = [at(TODAY, "00:00"), at(TODAY, "23:59")] as const

describe("reminders", () => {
  it("come in the morning, at their time and in the evening", () => {
    const quests = [
      make({
        title: "Licence",
        steps: [step("Photo", TODAY, "15:00"), step("Test", "2026-12-28")],
      }),
      make({ title: "Call mom", due: TODAY }),
    ]
    assert.deepEqual(said(quests, ...DAY), [
      ["2026-12-24T08:00", "2 things for today", "Photo and Call mom"],
      ["2026-12-24T15:00", "Photo", "15:00 · Licence"],
      ["2026-12-24T20:00", "2 things left for today", "Photo and Call mom"],
    ])
  })

  it("say nothing on a day with nothing, of what is done, paused or not to be reminded of", () => {
    const todo = make({ title: "Call mom", due: TODAY })
    assert.deepEqual(
      said([make({ steps: [step("Test", "2026-12-28")] })], ...DAY),
      []
    )
    assert.deepEqual(
      said([tick(todo, todo.steps[0].id, true, TODAY)!.quest], ...DAY),
      []
    )
    assert.deepEqual(said([{ ...todo, status: "paused" }], ...DAY), [])
    assert.deepEqual(said([{ ...todo, remind: false }], ...DAY), [])
  })

  it("bring up what is late for three days, and then let it be", () => {
    const quest = make({
      title: "Licence",
      steps: [step("Papers", "2026-12-21")],
    })
    assert.deepEqual(said([quest], ...DAY), [
      [
        "2026-12-24T08:00",
        "Still open: Papers",
        "Do it today, or give it another day.",
      ],
    ])
    assert.deepEqual(
      said([make({ steps: [step("Papers", "2026-12-20")] })], ...DAY),
      []
    )
    const both = make({
      title: "Licence",
      steps: [step("Papers", "2026-12-23"), step("Photo", TODAY)],
    })
    assert.deepEqual(said([both], ...DAY)[0], [
      "2026-12-24T08:00",
      "Today: Photo",
      "Licence · 1 still open from before",
    ])
  })

  it("name the last day of a goal, unless a step is due then anyway", () => {
    const quest = make({
      title: "Essay",
      due: TODAY,
      steps: [step("Write", null), step("Read", null)],
    })
    assert.deepEqual(said([quest], ...DAY), [
      ["2026-12-24T08:00", "Last day for: Essay", ""],
    ])
    const both = make({
      title: "Essay",
      due: TODAY,
      steps: [step("Write", null), step("Hand in", TODAY)],
    })
    assert.deepEqual(said([both], ...DAY)[0], [
      "2026-12-24T08:00",
      "Today: Hand in",
      "Essay",
    ])
  })

  it("mention the days in a row while they are at stake", () => {
    const todo = make({ title: "Call mom", due: TODAY })
    const evening = (streak: { current: number; today: boolean }) =>
      said([todo], ...DAY, TIMES, streak).at(-1)
    assert.deepEqual(evening({ current: 5, today: false }), [
      "2026-12-24T20:00",
      "Left for today: Call mom",
      "One thing done keeps your 5 days in a row going.",
    ])
    assert.equal(evening({ current: 5, today: true })?.[2], "")
  })

  it("only come at the times someone wants", () => {
    const quest = make({ steps: [step("Photo", TODAY, "15:00")] })
    assert.deepEqual(
      said([quest], ...DAY, { ...TIMES, morning: null, evening: null }).map(
        ([time]) => time
      ),
      ["2026-12-24T15:00"]
    )
    assert.deepEqual(
      said([quest], ...DAY, { ...TIMES, evening: null, timed: false }).map(
        ([time]) => time
      ),
      ["2026-12-24T08:00"]
    )
  })

  it("have a name of their own, so that none is sent twice", () => {
    const quest = make({
      title: "A",
      steps: [step("Photo", TODAY, "15:00"), step("Call", TODAY, "15:00")],
    })
    const keys = remindersBetween([quest], TIMES, ...DAY).map(reminderKey)
    assert.equal(new Set(keys).size, 4)
  })
})

describe("when to look next", () => {
  const routine = (days: number[], more = {}) =>
    make({
      kind: "routine",
      routine: { days, time: null, minutes: null, until: null, ...more },
    })

  it("is the first thing there is to say", () => {
    const quests = [make({ steps: [step("Photo", TODAY, "15:00")] })]
    assert.equal(
      nextLook(quests, TIMES, at(TODAY, "07:00")),
      at(TODAY, "08:00")
    )
    assert.equal(
      nextLook(quests, TIMES, at(TODAY, "08:00")),
      at(TODAY, "15:00")
    )
    assert.equal(
      nextLook(quests, TIMES, at(TODAY, "15:00")),
      at(TODAY, "20:00")
    )
    // It is brought up again the next three mornings.
    assert.equal(
      nextLook(quests, TIMES, at(TODAY, "20:00")),
      at("2026-12-25", "08:00")
    )
    assert.equal(
      nextLook([routine([1])], TIMES, at(TODAY, "09:00")),
      at("2026-12-28", "08:00")
    )
  })

  it("is in a few days when it is still far away, and never when there is nothing", () => {
    const now = at(TODAY, "09:00")
    assert.equal(
      nextLook([make({ steps: [step("Test", "2027-05-01")] })], TIMES, now),
      now + FARTHEST_MS
    )
    assert.equal(
      nextLook([make({ steps: [step("Someday", null)] })], TIMES, now),
      null
    )
    assert.equal(
      nextLook([make({ steps: [step("Long ago", "2026-11-01")] })], TIMES, now),
      null
    )
    assert.equal(
      nextLook([routine([1], { until: "2026-12-20" })], TIMES, now),
      null
    )
    assert.equal(nextLook([], TIMES, now), null)
    assert.equal(
      nextLook(
        [make({ due: TODAY })],
        { ...TIMES, morning: null, evening: null, timed: false },
        now
      ),
      null
    )
  })

  it("follows the clock when it changes", () => {
    const berlin = { ...TIMES, zone: "Europe/Berlin" }
    const quest = make(
      { steps: [step("Call", "2027-03-28", "09:00")] },
      "2027-03-27"
    )
    // Summer time begins that night: 8:00 is an hour earlier.
    assert.equal(
      nextLook([quest], berlin, Date.parse("2027-03-27T12:00:00Z")),
      Date.parse("2027-03-28T06:00:00Z")
    )
  })
})
