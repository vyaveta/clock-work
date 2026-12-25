import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { draftOf, draftShape, emptyDraft } from "./lib/draft"
import {
  badgesOf,
  hasBadge,
  levelOf,
  streakOf,
  withDeeds,
  xpFor,
} from "./lib/game"
import {
  agenda,
  bonusOf,
  changeQuest,
  comesRound,
  dueOn,
  isTodo,
  moveStep,
  newQuest,
  nextStep,
  overdue,
  routineRun,
  spreadSteps,
  tick,
} from "./lib/quest"
import { READY_MADE, readyMade } from "./lib/ready-made"
import { readQuest } from "./lib/saved"
import type { Board, Quest, QuestDraft } from "./types"

const TODAY = "2026-12-24" // a Thursday

let ids = 0
const newId = () => `s${++ids}`
const make = (draft: Partial<QuestDraft>): Quest =>
  newQuest(
    { ...emptyDraft(draft.kind), title: "Quest", ...draft },
    { id: `q${++ids}`, today: TODAY, now: "2026-12-24T10:00:00.000Z", newId }
  )
const step = (
  title: string,
  due: string | null = null,
  time: string | null = null
) => ({
  title,
  due,
  time,
  minutes: null,
})
const routine = (days: number[], more = {}): Partial<QuestDraft> => ({
  kind: "routine",
  routine: { days, time: null, minutes: null, until: null, ...more },
})

describe("a quest", () => {
  it("always has something to do", () => {
    const todo = make({ title: "Call mom", due: TODAY })
    assert.equal(todo.steps.length, 1)
    assert.equal(todo.steps[0].title, "Call mom")
    assert.equal(todo.steps[0].due, TODAY)
    assert.ok(isTodo(todo))
    assert.equal(isTodo(make({ steps: [step("Other words")] })), false)
  })

  it("is finished with its last step, with a bonus, and open again without it", () => {
    const quest = make({ effort: "hard", steps: [step("One"), step("Two")] })
    const [one, two] = quest.steps
    const first = tick(quest, one.id, true, TODAY)!
    assert.deepEqual(
      first.earned.map(({ item, xp }) => [item, xp]),
      [[one.id, 40]]
    )
    assert.equal(first.quest.status, "active")
    // Ticking it twice changes nothing.
    assert.equal(tick(first.quest, one.id, true, TODAY)!.quest, first.quest)

    const second = tick(first.quest, two.id, true, TODAY)!
    assert.deepEqual(
      second.earned.map(({ item, xp }) => [item, xp]),
      [
        [two.id, 40],
        ["quest", 40],
      ]
    )
    assert.equal(second.quest.status, "done")
    assert.equal(second.quest.finished, TODAY)

    const back = tick(second.quest, one.id, false, TODAY)!
    assert.deepEqual(back.taken, [one.id, "quest"])
    assert.equal(back.quest.status, "active")
    assert.equal(back.quest.finished, null)
    assert.equal(tick(quest, "nothing", true, TODAY), null)
  })

  it("has no bonus for a single step", () => {
    const todo = make({ title: "Call mom" })
    const done = tick(todo, todo.steps[0].id, true, TODAY)!
    assert.equal(done.quest.status, "done")
    assert.equal(bonusOf(todo), 0)
    assert.equal(
      done.earned.reduce((sum, { xp }) => sum + xp, 0),
      20
    )
  })

  it("keeps what was done when it is changed", () => {
    const quest = tick(
      make({ steps: [step("One"), step("Two"), step("Three")] }),
      `s${ids - 1}`,
      true,
      TODAY
    )!.quest
    const draft = draftOf(quest)
    assert.ok(draftShape.safeParse(draft).success)
    const done = quest.steps.find((one) => one.done)!
    const { quest: changed } = changeQuest(
      quest,
      {
        ...draft,
        title: "New name",
        steps: [draft.steps[2], draft.steps[0], step("Four")],
      },
      { today: TODAY, newId }
    )
    assert.equal(changed.title, "New name")
    assert.deepEqual(
      changed.steps.map(({ title }) => title),
      ["Three", "One", "Four"]
    )
    assert.equal(
      changed.steps.find(({ id }) => id === done.id)?.done ?? null,
      changed.steps.some(({ id }) => id === done.id) ? TODAY : null
    )
    // An id that was made up is a new step, and not somebody else's.
    const sneaky = changeQuest(
      quest,
      { ...draft, steps: [{ ...step("X"), id: "made-up" }] },
      { today: TODAY, newId }
    )
    assert.notEqual(sneaky.quest.steps[0].id, "made-up")
  })

  it("is finished when the last open step is taken out, and opened by a new one", () => {
    const quest = tick(
      make({ steps: [step("One"), step("Two")] }),
      `s${ids - 1}`,
      true,
      TODAY
    )!.quest
    const draft = draftOf(quest)
    const doneId = quest.steps.find((one) => one.done)!.id
    const finished = changeQuest(
      quest,
      { ...draft, steps: draft.steps.filter(({ id }) => id === doneId) },
      { today: TODAY, newId }
    )
    assert.equal(finished.quest.status, "done")
    assert.equal(finished.earned[0].item, "quest")
    const more = changeQuest(
      finished.quest,
      {
        ...draftOf(finished.quest),
        steps: [...draftOf(finished.quest).steps, step("More")],
      },
      { today: TODAY, newId }
    )
    assert.equal(more.quest.status, "active")
    assert.deepEqual(more.taken, ["quest"])
  })

  it("renames the one step of a to-do with it", () => {
    const todo = make({ title: "Call mom" })
    const { quest } = changeQuest(
      todo,
      { ...draftOf(todo), title: "Call dad" },
      { today: TODAY, newId }
    )
    assert.ok(isTodo(quest))
    assert.equal(quest.steps[0].title, "Call dad")
  })

  it("says what to do next", () => {
    assert.equal(
      nextStep(make({ steps: [step("A"), step("B", TODAY)] }))?.title,
      "A"
    )
    assert.equal(
      nextStep(make({ steps: [step("A", "2027-01-05"), step("B", TODAY)] }))
        ?.title,
      "B"
    )
    assert.equal(
      nextStep(
        make({ steps: [step("A", TODAY, "18:00"), step("B", TODAY, "09:00")] })
      )?.title,
      "B"
    )
    assert.equal(nextStep({ steps: [] }), null)
  })

  it("moves a step that is open", () => {
    const quest = make({ steps: [step("A", TODAY, "09:00")] })
    const [{ id }] = quest.steps
    assert.deepEqual(
      moveStep(quest, id, "2026-12-26", "10:00")?.steps[0].due,
      "2026-12-26"
    )
    // A time without a day means nothing.
    assert.equal(moveStep(quest, id, null, "10:00")?.steps[0].time, null)
    const done = tick(quest, id, true, TODAY)!.quest
    assert.equal(moveStep(done, id, "2026-12-26", null), null)
  })
})

describe("a routine", () => {
  const gym = make({ title: "Gym", ...routine([1, 4]) })

  it("comes round on its days, from the day it was made", () => {
    assert.equal(comesRound(gym, TODAY), true)
    assert.equal(comesRound(gym, "2026-12-25"), false)
    assert.equal(comesRound(gym, "2026-12-28"), true)
    assert.equal(comesRound(gym, "2026-12-21"), false)
    assert.equal(
      comesRound(make(routine([1], { until: "2026-12-27" })), "2026-12-28"),
      false
    )
  })

  it("is ticked by day, and never for one that hasn't come", () => {
    const { quest, earned } = tick(gym, TODAY, true, TODAY)!
    assert.deepEqual(quest.routine?.log, [TODAY])
    assert.equal(earned[0].item, TODAY)
    assert.equal(tick(gym, "2026-12-28", true, TODAY), null)
    assert.equal(tick(gym, "2026-12-20", true, TODAY), null)
    assert.deepEqual(tick(quest, TODAY, false, TODAY)?.taken, [TODAY])
  })

  it("counts the rounds in a row, and today only once it is over", () => {
    let quest = gym
    quest = tick(quest, TODAY, true, "2026-12-31")!.quest
    quest = tick(quest, "2026-12-28", true, "2026-12-31")!.quest
    assert.equal(routineRun(quest, "2026-12-31"), 2)
    assert.equal(routineRun(quest, "2027-01-01"), 0)
  })
})

describe("what is due", () => {
  const licence = make({
    title: "Licence",
    due: "2026-12-30",
    steps: [
      step("Papers", "2026-12-22"),
      step("Photo", TODAY, "15:00"),
      step("Test", "2026-12-28"),
    ],
  })
  const daily = make({
    title: "Walk",
    ...routine([0, 1, 2, 3, 4, 5, 6], { time: "08:00" }),
  })

  it("is in order, with the time first", () => {
    assert.deepEqual(
      dueOn([licence, daily], TODAY).map(({ title, time }) => [title, time]),
      [
        ["Walk", "08:00"],
        ["Photo", "15:00"],
      ]
    )
    assert.deepEqual(
      agenda([licence], TODAY, "2026-12-31").map(({ kind, title, day }) => [
        kind,
        title,
        day,
      ]),
      [
        ["step", "Photo", TODAY],
        ["step", "Test", "2026-12-28"],
        ["finish", "Licence", "2026-12-30"],
      ]
    )
    assert.deepEqual(
      overdue([licence], TODAY).map(({ title }) => title),
      ["Papers"]
    )
  })

  it("leaves out what is paused", () => {
    const paused: Quest = { ...licence, status: "paused" }
    assert.deepEqual(agenda([paused], TODAY, "2026-12-31"), [])
    assert.deepEqual(overdue([paused], TODAY), [])
  })
})

describe("spreading steps", () => {
  it("gives every open step without a day one, in order", () => {
    const spread = spreadSteps(
      [step("A"), step("B"), step("C")],
      TODAY,
      "2026-12-31"
    )
    assert.deepEqual(
      spread.map(({ due }) => due),
      ["2026-12-26", "2026-12-29", "2026-12-31"]
    )
  })

  it("keeps the days there are, and nothing comes before what stands above it", () => {
    const spread = spreadSteps(
      [
        step("A", "2026-12-30"),
        step("B"),
        { ...step("C"), done: TODAY },
        step("D"),
      ],
      TODAY,
      "2026-12-31"
    )
    assert.deepEqual(
      spread.map(({ due }) => due),
      ["2026-12-30", "2026-12-30", null, "2026-12-31"]
    )
    const same = [step("A")]
    assert.equal(spreadSteps(same, "2027-01-01", TODAY), same)
  })
})

describe("the game", () => {
  it("asks a little more for each level", () => {
    assert.deepEqual(
      [1, 2, 3, 4, 5, 10].map(xpFor),
      [0, 100, 250, 450, 700, 2700]
    )
    assert.deepEqual(levelOf(0), {
      level: 1,
      title: "Newcomer",
      into: 0,
      needs: 100,
    })
    assert.equal(levelOf(99).level, 1)
    assert.deepEqual(levelOf(100), {
      level: 2,
      title: "Starter",
      into: 0,
      needs: 150,
    })
    assert.equal(levelOf(1_000_000).title, "Legend")
  })

  it("counts days in a row", () => {
    const day = (day: string) => ({ day, xp: 10, deeds: 1 })
    assert.deepEqual(streakOf([day("2026-12-22"), day("2026-12-23")], TODAY), {
      current: 2,
      longest: 2,
      today: false,
    })
    assert.deepEqual(
      streakOf(
        [day("2026-12-20"), day("2026-12-21"), day("2026-12-23"), day(TODAY)],
        TODAY
      ),
      { current: 2, longest: 2, today: true }
    )
    assert.equal(streakOf([day("2026-12-22")], TODAY).current, 0)
    // The bonus for a quest alone is no day of its own.
    assert.equal(streakOf([{ day: TODAY, xp: 20, deeds: 0 }], TODAY).current, 0)
  })

  it("shows at once what the database will say", () => {
    const quest = make({ area: "study", steps: [step("One"), step("Two")] })
    let board: Board = {
      quests: [quest],
      days: [],
      totals: { xp: 0, deeds: 0, quests: 0, areas: {} },
      recent: [],
      about: "",
    }
    let now = quest
    for (const { id } of quest.steps) {
      const outcome = tick(now, id, true, TODAY)!
      board = withDeeds(board, quest.id, outcome.earned, outcome.taken)
      now = outcome.quest
    }
    assert.deepEqual(board.totals, {
      xp: 60,
      deeds: 2,
      quests: 1,
      areas: { study: 2 },
    })
    assert.deepEqual(board.days, [{ day: TODAY, xp: 60, deeds: 2 }])
    assert.equal(board.recent[0].item, "quest")
    const badges = badgesOf(board.totals, streakOf(board.days, TODAY)).filter(
      hasBadge
    )
    assert.deepEqual(
      badges.map(({ id }) => id),
      ["first", "quest1"]
    )

    const undone = tick(now, quest.steps[1].id, false, TODAY)!
    board = withDeeds(board, quest.id, undone.earned, undone.taken)
    assert.deepEqual(board.totals, {
      xp: 20,
      deeds: 1,
      quests: 0,
      areas: { study: 1 },
    })
  })
})

describe("ready-made quests", () => {
  it("can all be saved as they are, with their days in order", () => {
    for (const { id } of READY_MADE) {
      const draft = readyMade(id, TODAY)!
      assert.ok(draftShape.safeParse(draft).success, id)
      const days = draft.steps.map(({ due }) => due!)
      assert.deepEqual(days, [...days].sort(), id)
      assert.deepEqual(
        readQuest(JSON.parse(JSON.stringify(make(draft)))) !== null,
        true,
        id
      )
    }
    assert.equal(readyMade("nothing", TODAY), null)
  })
})

describe("what can be saved", () => {
  const good = { ...emptyDraft(), title: "Quest" }
  it("is checked in plain words", () => {
    const problem = (draft: unknown) =>
      draftShape.safeParse(draft).error?.issues[0]?.message
    assert.equal(problem(good), undefined)
    assert.equal(problem({ ...good, title: "  " }), "Give your quest a name.")
    assert.equal(problem({ ...good, due: "2026-02-30" }), "That is not a date.")
    assert.equal(
      problem({ ...good, steps: [step("")] }),
      "Every step needs a few words."
    )
    assert.equal(
      problem({ ...good, kind: "routine" }),
      "Choose the days it comes round."
    )
    assert.equal(
      problem({
        ...good,
        kind: "routine",
        routine: { days: [], time: null, minutes: null, until: null },
      }),
      "Choose at least one day."
    )
    assert.equal(
      problem({ ...good, steps: [step("A", TODAY, "25:00")] }),
      "That is not a time."
    )
  })
})
