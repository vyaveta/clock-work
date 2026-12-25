import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { needsCare } from "./lib/care"
import { draftShape, emptyDraft } from "./lib/draft"
import { newQuest, tick } from "./lib/quest"
import { planMessage, planPrompt, readPlan, toldQuests } from "./lib/talk"
import type { Quest, QuestDraft } from "./types"

const TODAY = "2026-12-24" // a Thursday

let ids = 0
const make = (draft: Partial<QuestDraft>): Quest =>
  newQuest(
    { ...emptyDraft(draft.kind), title: "Quest", ...draft },
    { id: `q${++ids}`, today: TODAY, now: "", newId: () => `s${++ids}` }
  )
const step = (title: string, due: string | null = null) => ({
  title,
  due,
  time: null,
  minutes: null,
})
const licence = make({
  title: "Get my licence",
  area: "paperwork",
  due: "2027-02-28",
  steps: [step("Find the papers"), step("Book the eye test", "2026-12-28")],
})
const gym = make({
  title: "Gym",
  kind: "routine",
  routine: { days: [1, 4], time: "18:00", minutes: null, until: null },
})

const read = (answer: unknown, quests: Quest[] = [], about = "") => {
  const plan = readPlan(
    typeof answer === "string" ? answer : JSON.stringify(answer),
    { today: TODAY, told: toldQuests(quests), quests, about }
  )
  // Whatever comes out of it can be saved.
  for (const quest of plan?.offer?.quests ?? [])
    assert.ok(draftShape.safeParse(quest).success, JSON.stringify(quest))
  return plan
}

describe("what Pika is told", () => {
  it("has the date, the form and every area", () => {
    const prompt = planPrompt({ today: TODAY, time: "14:05" })
    assert.match(prompt, /Now it is Thursday 2026-12-24, 14:05/)
    assert.match(prompt, /Wednesday 2027-01-06/)
    assert.match(prompt, /paperwork \(licences, forms, appointments\)/)
    const example = prompt.slice(prompt.lastIndexOf('\n{"say"') + 1)
    assert.ok(read(example)?.offer?.quests.length)
  })

  it("has their quests by number, their note and the talk", () => {
    const done = tick(
      make({ title: "Call mom" }),
      `s${ids}`,
      true,
      TODAY
    )!.quest
    const told = toldQuests([gym, { ...licence, status: "paused" }, done])
    assert.deepEqual(
      told.map(({ title }) => title),
      ["Gym", "Get my licence"]
    )
    const message = planMessage("I found the papers", {
      about: "Works evenings",
      quests: told,
      today: TODAY,
      talk: [
        { id: 1, who: "you", text: "Hi" },
        {
          id: 2,
          who: "pika",
          text: "Hello!",
          offer: {
            quests: [{ ...emptyDraft(), title: "Sleep" }],
            changes: [],
            remember: "",
            taken: ["0"],
          },
        },
      ],
    })
    assert.equal(
      message,
      `Their note about themselves:
Works evenings

Their quests now:
1. Gym (health; comes round every Monday and Thursday, 18:00)
2. Get my licence (paperwork; to be finished by 2027-02-28; paused)
   step 1: Find the papers, no day yet
   step 2: Book the eye test, 2026-12-28

What was said before:
They: Hi
You: Hello!
   (You suggested the quest "Sleep" (they added it).)

They say now:
I found the papers`.replace("health", "other")
    )
  })

  it("stays short, however many quests there are", () => {
    const many = Array.from({ length: 200 }, (_, index) =>
      make({
        title: `Quest ${index} ${"x".repeat(90)}`,
        steps: Array.from({ length: 30 }, () => step("y".repeat(150))),
      })
    )
    const message = planMessage("Hi", {
      about: "",
      quests: toldQuests(many),
      talk: [],
      today: TODAY,
    })
    assert.ok(message.length < 7000, String(message.length))
  })
})

describe("what Pika answers", () => {
  it("becomes quests that can be saved", () => {
    const plan = read({
      say: "Let's do it.",
      quests: [
        {
          title: "Get fit",
          why: "To feel better",
          area: "health",
          effort: "easy",
          steps: [
            {
              title: "Buy shoes",
              due: "2026-12-26",
              time: "9:30",
              minutes: 60,
            },
            "Run once",
            { title: "", due: null },
          ],
          repeat: null,
          due: "2026-12-25",
          link: null,
        },
        {
          title: "Gym",
          repeat: {
            days: ["Mon", "thursday"],
            time: "18:00:00",
            minutes: "45",
          },
        },
        { title: "Learn Python", area: "study", link: "learning: Python" },
        {
          title: "Find a job",
          area: "nonsense",
          effort: "extreme",
          link: { to: "jobs" },
        },
      ],
    })!
    assert.equal(plan.say, "Let's do it.")
    const [fit, routine, python, job] = plan.offer!.quests
    assert.deepEqual(fit.steps, [
      { title: "Buy shoes", due: "2026-12-26", time: "09:30", minutes: 60 },
      { title: "Run once", due: null, time: null, minutes: null },
    ])
    // The end was before the last step.
    assert.equal(fit.due, "2026-12-26")
    assert.equal(routine.kind, "routine")
    assert.deepEqual(routine.routine, {
      days: [1, 4],
      time: "18:00",
      minutes: 45,
      until: null,
    })
    assert.deepEqual(python.link, { to: "learning", subject: "Python" })
    assert.equal(job.area, "career")
    assert.equal(job.effort, "medium")
    assert.deepEqual(job.link, { to: "jobs" })
    assert.deepEqual(plan.offer!.taken, [])
  })

  it("has no days that are over, or that don't exist", () => {
    const [quest] = read({
      say: "Ok",
      quests: [
        {
          title: "A",
          due: "2025-01-05",
          steps: [
            step("a", "2026-12-23"),
            step("b", "2027-02-30"),
            step("c", "2099-01-01"),
            step("d", "2026-12-24T10:00"),
          ],
        },
      ],
    })!.offer!.quests
    assert.equal(quest.due, null)
    assert.deepEqual(
      quest.steps.map(({ due }) => due),
      [null, null, null, TODAY]
    )
  })

  it("reads days of the week in every way they are written", () => {
    const days = (repeat: unknown) =>
      read({ say: "Ok", quests: [{ title: "A", repeat }] })!.offer!.quests[0]
        .routine?.days
    assert.deepEqual(days({ days: ["weekdays"] }), [1, 2, 3, 4, 5])
    assert.deepEqual(days({ days: "daily" }), [0, 1, 2, 3, 4, 5, 6])
    assert.deepEqual(days("every day"), [0, 1, 2, 3, 4, 5, 6])
    assert.deepEqual(days({ days: [1, 7, 12] }), [0, 1])
    assert.deepEqual(days("mon, wed & sunday"), [0, 1, 3])
    assert.equal(days({ days: [] }), undefined)
  })

  it("keeps the time of something small", () => {
    const [quest] = read({
      say: "Ok",
      quests: [{ title: "Call mom", due: "2026-12-25", time: "17:00" }],
    })!.offer!.quests
    assert.deepEqual(quest.steps, [
      { title: "Call mom", due: "2026-12-25", time: "17:00", minutes: null },
    ])
  })

  it("doesn't suggest what is there already", () => {
    const plan = read(
      {
        say: "Ok",
        quests: [
          { title: "get my licence!" },
          { title: "Sleep" },
          { title: "sleep" },
        ],
      },
      [licence]
    )!
    assert.deepEqual(
      plan.offer!.quests.map(({ title }) => title),
      ["Sleep"]
    )
  })

  it("changes the quests that are there, by their numbers", () => {
    // The licence comes first, as it has a day to be finished.
    const changes = (...list: unknown[]) =>
      read({ say: "Ok", changes: list }, [gym, licence])?.offer?.changes.map(
        ({ label }) => label
      )
    assert.deepEqual(
      changes(
        { do: "done", quest: 1, step: 1 },
        {
          do: "move",
          quest: "1",
          step: "1.2",
          due: "2027-01-04",
          time: "10:00",
        },
        {
          do: "add",
          quest: 1,
          steps: ["Pay the fee", { title: "find the papers" }],
        },
        { do: "done", quest: 2 }
      ),
      [
        "Tick off “Find the papers”",
        "Move “Book the eye test” to 4 Jan 2027, 10:00",
        "Add “Pay the fee” to “Get my licence”",
        "Tick off “Gym”",
      ]
    )
    assert.equal(
      changes(
        { do: "done", quest: 3, step: 1 },
        { do: "done", quest: 1, step: 9 },
        { do: "move", quest: 1, step: 1, due: "2020-01-01" },
        { do: "add", quest: 2, steps: ["x"] },
        { do: "delete", quest: 1 }
      ),
      undefined
    )
  })

  it("remembers something only once", () => {
    assert.equal(
      read({ say: "Ok", remember: "Works evenings" })!.offer!.remember,
      "Works evenings"
    )
    assert.equal(
      read(
        { say: "Ok", remember: "works evenings" },
        [],
        "Works evenings until March"
      )!.offer,
      undefined
    )
  })

  it("can be read when it isn't quite JSON", () => {
    assert.equal(read("Sure! How are you?")!.say, "Sure! How are you?")
    assert.equal(
      read('Here:\n```json\n{"say":"Hi","quests":[],}\n```')!.say,
      "Hi"
    )
    assert.equal(
      read('{"say":"One\n\nTwo **three**","quests":[]}')!.say,
      "One\n\nTwo three"
    )
    assert.equal(read('<think>{hm}</think>{"say":"Hi"}')!.say, "Hi")
    assert.equal(read("{}"), null)
    assert.equal(read(""), null)
    assert.match(read({ quests: [{ title: "Sleep" }] })!.say, /Take what fits/)
  })

  it("keeps what was whole when it was cut off", () => {
    const whole = JSON.stringify({
      say: 'Here "goes"',
      quests: [
        { title: "One", steps: [step("a"), step("b")] },
        { title: "Two", steps: [step("c"), step("d")] },
      ],
    })
    const plan = read(`${whole.slice(0, whole.indexOf('"d"') + 2)} …`)!
    assert.equal(plan.say, 'Here "goes"')
    assert.deepEqual(
      plan.offer!.quests.map(({ title, steps }) => [title, steps.length]),
      [
        ["One", 2],
        ["Two", 1],
      ]
    )
    assert.equal(read('{"say":"Only this","que …')!.say, "Only this")
  })
})

describe("someone in danger", () => {
  it("is noticed", () => {
    for (const text of [
      "I want to kill myself",
      "i just wanna die",
      "I don’t want to live anymore",
      "sometimes I think about hurting myself",
      "I've been cutting myself again",
      "they'd be better off without me",
      "i feel suicidal",
      "I wish I was dead",
      "I want to end it all",
    ])
      assert.ok(needsCare(text), text)
  })

  it("isn't seen in everything", () => {
    for (const text of [
      "I hurt myself at the gym, so no running for two weeks",
      "I need to cut myself some slack",
      "I've been cutting myself some slack",
      "this essay is killing me",
      "I wanted to die of embarrassment",
      "write an essay on suicide prevention",
      "I don't want to live in this flat any more",
      "I don't want to live with my parents",
      "my deadline is Friday and I'm dead tired",
      "end my lease and end my contract",
    ])
      assert.equal(needsCare(text), false, text)
  })

  it("gets no quests, whatever the AI wrote", () => {
    const plan = read(
      {
        say: "I'm glad you told me.",
        care: true,
        quests: [{ title: "Sleep" }],
        changes: [{ do: "done", quest: 1, step: 1 }],
      },
      [licence]
    )!
    assert.equal(plan.care, true)
    assert.equal(plan.offer, undefined)
  })
})
