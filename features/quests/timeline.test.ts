import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { emptyDraft, notPast } from "./lib/draft"
import { moveStep, newQuest, tick } from "./lib/quest"
import { placeOf, timelineOf } from "./lib/timeline"
import type { Quest, QuestDraft } from "./types"

const TODAY = "2026-12-24" // a Thursday

let ids = 0
const make = (
  draft: Partial<QuestDraft>,
  now = "2026-12-24T10:00:00.000Z"
): Quest =>
  newQuest(
    { ...emptyDraft(draft.kind), title: "Quest", ...draft },
    { id: `q${++ids}`, today: TODAY, now, newId: () => `s${++ids}` }
  )
const step = (title: string, due: string | null) => ({
  title,
  due,
  time: due && "09:00",
  minutes: null,
})
const routine = (until: string | null) =>
  make({
    title: "Gym",
    kind: "routine",
    routine: { days: [1, 3], time: "18:00", minutes: 45, until },
  })

describe("the timeline", () => {
  it("shows five whole weeks, also when nothing is planned", () => {
    assert.deepEqual(timelineOf([], TODAY), {
      from: "2026-12-21",
      until: "2027-01-24",
      rows: [],
    })
  })

  it("goes on for as long as the longest quest, in whole weeks", () => {
    const long = make({ due: "2027-03-02", steps: [step("One", TODAY)] })
    const { until, rows } = timelineOf([long], TODAY)
    assert.equal(until, "2027-03-07")
    assert.equal(rows[0].last, "2027-03-02")
    // What years ahead holds doesn't make everything before it too small to see.
    const far = make({ due: "2030-01-01", steps: [step("One", TODAY)] })
    assert.equal(timelineOf([far], TODAY).until, "2027-09-26")
  })

  it("puts what ends first at the top, and what never ends at the end", () => {
    const [soon, later, always] = [
      make({ title: "Soon", steps: [step("A", "2026-12-28")] }),
      make({ title: "Later", steps: [step("A", "2027-01-10")] }),
      routine(null),
    ]
    const { rows, until } = timelineOf([always, later, soon], TODAY)
    assert.deepEqual(
      rows.map(({ quest }) => quest.title),
      ["Soon", "Later", "Gym"]
    )
    assert.equal(rows[2].last, until)
  })

  it("starts with what is late, and says what is done, open and late", () => {
    const quest = make(
      {
        title: "Licence",
        due: "2027-01-08",
        steps: [
          step("Papers", "2026-12-14"),
          step("Eye test", "2026-12-15"),
          step("Theory", "2026-12-30"),
        ],
      },
      "2026-12-10T10:00:00.000Z"
    )
    const ticked = tick(quest, quest.steps[0].id, true, TODAY)!.quest
    const { from, rows } = timelineOf([ticked], TODAY)
    assert.equal(from, "2026-12-14")
    assert.equal(rows[0].first, "2026-12-14")
    assert.deepEqual(
      rows[0].days.map(({ day, marks }) => [day, marks[0].state]),
      [
        ["2026-12-14", "done"],
        ["2026-12-15", "late"],
        ["2026-12-30", "open"],
        ["2027-01-08", "open"],
      ]
    )
    assert.ok(rows[0].days.at(-1)!.marks[0].isEnd)
  })

  it("leaves out what is finished, paused, over or has no day", () => {
    const paused: Quest = {
      ...make({ steps: [step("A", TODAY)] }),
      status: "paused",
    }
    assert.deepEqual(
      timelineOf(
        [paused, make({ title: "Some day" }), routine("2026-12-20")],
        TODAY
      ).rows,
      []
    )
  })

  it("puts a day in the middle of its place", () => {
    const line = timelineOf([], TODAY)
    assert.equal(placeOf("2026-12-21", line), 0.5 / 35)
    assert.equal(placeOf("2027-01-24", line), 34.5 / 35)
  })
})

describe("changing days", () => {
  it("moves one thing to do as a whole", () => {
    const todo = make({ title: "Call mom", due: TODAY })
    const moved = moveStep(todo, todo.steps[0].id, "2026-12-26", null)!
    assert.equal(moved.due, "2026-12-26")
    assert.equal(moved.steps[0].due, "2026-12-26")
    // The day a goal should be finished by is its own.
    const goal = make({ due: "2027-01-08", steps: [step("A", TODAY)] })
    const later = moveStep(goal, goal.steps[0].id, "2026-12-26", "10:00")!
    assert.equal(later.due, "2027-01-08")
    assert.equal(later.steps[0].time, "10:00")
  })

  it("drops the days of an old suggestion that are over", () => {
    const draft: QuestDraft = {
      ...emptyDraft(),
      title: "Move",
      due: "2026-12-20",
      steps: [step("Pack", "2026-12-19"), step("Move", "2026-12-24")],
    }
    const now = notPast(draft, TODAY)
    assert.equal(now.due, null)
    assert.deepEqual(
      now.steps.map(({ due, time }) => [due, time]),
      [
        [null, null],
        ["2026-12-24", "09:00"],
      ]
    )
  })
})
