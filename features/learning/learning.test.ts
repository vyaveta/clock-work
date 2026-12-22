import assert from "node:assert/strict"
import { test } from "node:test"
import { defaultModel } from "./ai-providers"
import { shuffleOptions, toLesson, toQuiz } from "./lib/content"
import {
  addDays,
  daysBetween,
  duration,
  isDay,
  isPlausibleToday,
  weekStart,
} from "./lib/dates"
import { studyCalendar } from "./lib/ics"
import { extractJson, fillMissing } from "./lib/json"
import { NODE_SIZE, layoutRoadmap } from "./lib/layout"
import { parseInline, parseMarkdown } from "./lib/markdown"
import { merge, optionName, statusFromNotion } from "./lib/notion-map"
import {
  addPartsBefore,
  addTopicTo,
  buildRoadmap,
  removeTopicFrom,
  topicNumbers,
} from "./lib/roadmap"
import {
  applyStatus,
  forecast,
  milestones,
  nextReview,
  nextTopics,
  planSchedule,
  progressOf,
  streakOf,
} from "./lib/schedule"
import { applySync } from "./lib/sync"
import type { ActivityDay, LearningPlan } from "./types"

const NOW = "2026-12-22T10:00:00.000Z"
const TODAY = "2026-12-22"

const part = (
  key: string,
  title: string,
  needs: string[] = [],
  minutes = 60
) => ({
  key,
  title,
  summary: `About ${title}`,
  minutes,
  difficulty: 2,
  needs,
})

function samplePlan(): LearningPlan {
  const roadmap = buildRoadmap(
    {
      title: "Rust",
      summary: "Learn Rust",
      modules: [
        {
          title: "Basics",
          summary: "",
          project: "A CLI",
          topics: [
            part("a", "Syntax"),
            part("b", "Types", ["a", "zzz", "c"]),
            part("c", "Traits", ["B"]),
          ],
        },
        { title: "Empty", summary: "", project: "", topics: [part("x", "  ")] },
        {
          title: "Async",
          summary: "",
          project: "",
          topics: [part("d", "Futures", ["c"], 5000)],
        },
      ],
    },
    NOW
  )
  return {
    id: "plan1",
    subject: "rust",
    goal: "",
    known: "",
    level: "beginner",
    depth: "standard",
    targets: { weeklyHours: 7, date: null },
    schedule: {},
    startedOn: TODAY,
    ai: { provider: "groq", model: "openai/gpt-oss-120b", credentialId: null },
    notion: null,
    createdAt: NOW,
    updatedAt: NOW,
    version: 1,
    ...roadmap,
  }
}

const active = (date: string, minutes = 30, plan = "plan1"): ActivityDay => ({
  date,
  minutes,
  completed: 0,
  reviews: 0,
  byPlan: { [plan]: minutes },
})

test("days: real calendar days only, and arithmetic across months", () => {
  assert.equal(isDay("2026-02-30"), false)
  assert.equal(isDay("2028-02-29"), true)
  assert.equal(isDay("22-12-2026"), false)
  assert.equal(addDays("2026-12-31", 1), "2027-01-01")
  assert.equal(daysBetween("2026-12-22", "2027-01-01"), 10)
  // 22 December 2026 is a Tuesday.
  assert.equal(weekStart(TODAY), "2026-12-21")
  assert.equal(weekStart("2026-12-27"), "2026-12-21")
  assert.equal(isPlausibleToday("2026-12-23", new Date(NOW)), true)
  assert.equal(isPlausibleToday("2026-12-25", new Date(NOW)), false)
  assert.equal(duration(200), "3 h 20 min")
  assert.equal(duration(45), "45 min")
})

test("roadmap: ids, only earlier prerequisites, empty modules dropped, sizes held", () => {
  const plan = samplePlan()
  assert.deepEqual(
    plan.modules.map((module) => module.id),
    ["m1", "m2"]
  )
  assert.deepEqual(
    plan.topics.map((topic) => topic.id),
    ["t1", "t2", "t3", "t4"]
  )
  // "zzz" is unknown and "c" comes later, so only "a" is left.
  assert.deepEqual(plan.topics[1].prerequisites, ["t1"])
  // Keys are matched whatever their case.
  assert.deepEqual(plan.topics[2].prerequisites, ["t2"])
  assert.equal(plan.topics[3].moduleId, "m2")
  assert.equal(plan.topics[3].minutes, 600)
  assert.equal(topicNumbers(plan).get("t4"), "2.1")
})

test("roadmap: breaking a topic down chains the parts before it", () => {
  const plan = addPartsBefore(
    samplePlan(),
    "t2",
    [
      { title: "Integers", summary: "", minutes: 20, difficulty: 1 },
      { title: "Structs", summary: "", minutes: 30, difficulty: 2 },
    ],
    NOW
  )
  assert.deepEqual(
    plan.topics.map((topic) => topic.id),
    ["t1", "t5", "t6", "t2", "t3", "t4"]
  )
  const byId = new Map(plan.topics.map((topic) => [topic.id, topic]))
  assert.deepEqual(byId.get("t5")!.prerequisites, ["t1"])
  assert.deepEqual(byId.get("t6")!.prerequisites, ["t5"])
  assert.deepEqual(byId.get("t2")!.prerequisites, ["t1", "t6"])
  assert.equal(byId.get("t2")!.minutes, 15)
})

test("roadmap: adding and removing topics", () => {
  const added = addTopicTo(
    samplePlan(),
    "m1",
    { title: "Macros", minutes: 40 },
    NOW
  )!
  assert.equal(added.id, "t5")
  assert.deepEqual(
    added.plan.topics.map((topic) => topic.id),
    ["t1", "t2", "t3", "t5", "t4"]
  )
  assert.equal(
    addTopicTo(samplePlan(), "nope", { title: "x", minutes: 1 }, NOW),
    null
  )

  const removed = removeTopicFrom(samplePlan(), "t2")
  // Traits needed Types, which needed Syntax.
  assert.deepEqual(
    removed.topics.find((topic) => topic.id === "t3")!.prerequisites,
    ["t1"]
  )
  assert.equal(
    removeTopicFrom(removeTopicFrom(samplePlan(), "t4"), "zz").modules.length,
    1
  )
})

test("progress: next topics follow prerequisites; finishing schedules a review", () => {
  const plan = samplePlan()
  assert.deepEqual(
    nextTopics(plan).map((topic) => topic.id),
    ["t1"]
  )
  plan.topics[0] = applyStatus(plan.topics[0], "done", TODAY, NOW)
  assert.equal(plan.topics[0].review!.due, "2026-12-23")
  assert.equal(plan.topics[0].completedAt, NOW)
  assert.deepEqual(
    nextTopics(plan).map((topic) => topic.id),
    ["t2"]
  )
  assert.equal(progressOf(plan.topics).done, 1)

  const again = nextReview(plan.topics[0].review!, true, "2026-12-23")
  assert.deepEqual(again, { stage: 1, due: "2026-12-26", last: "2026-12-23" })
  assert.equal(nextReview(again, false, "2026-12-26").stage, 0)
  assert.equal(applyStatus(plan.topics[0], "todo", TODAY, NOW).review, null)
})

test("forecast: on track, behind, and the real pace", () => {
  const plan = samplePlan()
  // 780 minutes of work at 60 a day is 13 days.
  const free = forecast(plan, [], TODAY)
  assert.equal(free.remaining, 780)
  assert.equal(free.plannedFinish, "2027-01-03")
  assert.equal(free.paceFinish, null)

  plan.targets.date = "2026-12-28"
  const late = forecast(plan, [], TODAY)
  assert.equal(late.target!.daysLeft, 7)
  assert.equal(late.target!.neededDaily, 112)
  assert.equal(late.target!.onTrack, false)
  assert.equal(late.target!.behindDays, 6)

  plan.startedOn = "2026-12-20"
  const paced = forecast(
    plan,
    [active("2026-12-20", 90), active("2026-12-22", 90)],
    TODAY
  )
  assert.equal(paced.pace, 60)
  assert.equal(paced.paceFinish, "2027-01-03")
})

test("schedule: dates spread to the target and stay put; late modules are marked", () => {
  const plan = samplePlan()
  plan.targets.date = "2027-01-04"
  plan.schedule = planSchedule(plan, TODAY)
  assert.equal(plan.schedule.m2, "2027-01-04")
  assert.ok(plan.schedule.m1 < plan.schedule.m2)
  assert.equal(milestones(plan, TODAY)[0].late, false)
  assert.equal(milestones(plan, "2027-02-01")[0].late, true)

  plan.topics = plan.topics.map((topic) =>
    topic.moduleId === "m1" ? applyStatus(topic, "done", TODAY, NOW) : topic
  )
  const replanned = planSchedule(plan, "2026-12-30")
  assert.equal(replanned.m1, plan.schedule.m1)
  assert.equal(milestones(plan, "2027-02-01")[0].late, false)
})

test("streaks: today doesn't break a run until it is over", () => {
  const days = [
    active("2026-12-18"),
    active("2026-12-19"),
    active("2026-12-20"),
    active("2026-12-21"),
  ]
  assert.deepEqual(streakOf(days, TODAY), {
    current: 4,
    longest: 4,
    today: false,
  })
  assert.equal(streakOf([...days, active(TODAY)], TODAY).current, 5)
  assert.equal(streakOf(days, "2026-12-24").current, 0)
  assert.equal(streakOf([{ ...active(TODAY), minutes: 0 }], TODAY).current, 0)
})

test("map: module in the middle, topics beside it, nothing overlapping", () => {
  const nodes = layoutRoadmap(samplePlan())
  assert.equal(nodes.length, 6)
  const topics = nodes.filter((node) => node.kind === "topic")
  for (const a of topics)
    for (const b of topics)
      if (a !== b)
        assert.ok(
          Math.abs(a.x - b.x) >= NODE_SIZE.topic.width ||
            Math.abs(a.y - b.y) >= NODE_SIZE.topic.height,
          `${a.id} overlaps ${b.id}`
        )
  assert.ok(
    topics.some((node) => node.side === "left") &&
      topics.some((node) => node.side === "right")
  )

  // On a phone it is one column, read from the top: each module, then its topics.
  const column = layoutRoadmap(samplePlan(), { narrow: true })
  assert.equal(column.length, 6)
  column.slice(1).forEach((node, index) => {
    const above = column[index]
    assert.ok(
      node.y >= above.y + NODE_SIZE[above.kind].height,
      `${node.id} overlaps ${above.id}`
    )
  })
  assert.ok(
    column.every((node) => node.x + NODE_SIZE[node.kind].width / 2 === 0)
  )
})

test("markdown: code, lists, tables, and only web links", () => {
  const blocks = parseMarkdown(
    "# Title\n\nSome **bold** and `a*b` text.\n\n- one\n- two\n  more\n\n```ts\nconst a = 1 // **not bold**\n```\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n> quoted"
  )
  assert.deepEqual(
    blocks.map((block) => block.type),
    ["heading", "paragraph", "list", "code", "table", "quote"]
  )
  assert.equal(blocks[0].type === "heading" && blocks[0].level, 2)
  assert.equal(blocks[2].type === "list" && blocks[2].items.length, 2)
  assert.equal(
    blocks[3].type === "code" && blocks[3].text,
    "const a = 1 // **not bold**"
  )
  assert.deepEqual(parseInline("[x](javascript:alert(1))"), [
    { type: "text", text: "[x](javascript:alert(1))" },
  ])
  assert.deepEqual(parseInline("[x](https://a.dev)"), [
    { type: "link", text: "x", href: "https://a.dev" },
  ])
  assert.deepEqual(parseInline("2 * 3 * 4 and snake_case_name"), [
    { type: "text", text: "2 * 3 * 4 and snake_case_name" },
  ])
  // An unclosed fence still ends.
  assert.equal(parseMarkdown("```\nabc").length, 1)
})

test("AI answers: JSON found in prose, gaps filled", () => {
  assert.deepEqual(
    extractJson('<think>{"no":1}</think>Sure!\n```json\n{"a": [1,], }\n```'),
    { a: [1] }
  )
  assert.equal(extractJson("no json here"), undefined)
  const shape = {
    type: "object",
    properties: {
      title: { type: "string" },
      minutes: { type: "number" },
      needs: { type: "array", items: { type: "string" } },
    },
  }
  assert.deepEqual(fillMissing(shape, { minutes: "45", extra: true }), {
    title: "",
    minutes: 45,
    needs: [],
  })
})

test("AI content: bad questions dropped, options shuffled with the answer", () => {
  const quiz = toQuiz(
    {
      questions: [
        {
          question: "Q1",
          options: ["right", "b", "c", "d"],
          answer: 0,
          explanation: "",
        },
        { question: "Q2", options: ["a", "b"], answer: 5, explanation: "" },
      ],
    },
    NOW
  )!
  assert.equal(quiz.questions.length, 1)
  const mixed = shuffleOptions(quiz, () => 0)
  assert.equal(mixed.questions[0].options[mixed.questions[0].answer], "right")
  assert.equal(toQuiz({ questions: [] }, NOW), null)

  const lesson = toLesson(
    {
      overview: " hi ",
      keyPoints: ["a", ""],
      example: "",
      practice: [],
      pitfalls: [],
      searches: [{ label: "", query: "rust traits", kind: "podcast" }],
    },
    "m",
    NOW
  )!
  assert.deepEqual(lesson.searches, [
    { label: "rust traits", query: "rust traits", kind: "article" },
  ])
  assert.deepEqual(lesson.keyPoints, ["a"])
})

test("notion: three-way merge and status names", () => {
  assert.deepEqual(merge("todo", "done", "todo", true), {
    value: "done",
    from: "local",
  })
  assert.deepEqual(merge("todo", "todo", "done", false), {
    value: "done",
    from: "remote",
  })
  assert.deepEqual(merge("todo", "learning", "done", true), {
    value: "done",
    from: "remote",
  })
  assert.deepEqual(merge("todo", "learning", "done", false), {
    value: "learning",
    from: "local",
  })
  assert.equal(statusFromNotion("In progress"), "learning")
  assert.equal(statusFromNotion("Blocked"), null)
  assert.equal(optionName("Types, traits"), "Types · traits")
})

test("sync: a value changed meanwhile is kept; new Notion rows become topics", () => {
  const plan = samplePlan()
  plan.topics[0] = { ...plan.topics[0], status: "learning" }
  const link = {
    pageId: "p1",
    lessonSent: false,
    base: {
      status: "done" as const,
      notes: "",
      studied: 0,
      review: null,
      due: null,
    },
  }
  const result = {
    patches: [
      {
        topicId: "t1",
        seen: { status: "todo" as const, notes: "" },
        link,
        status: "done" as const,
      },
      {
        topicId: "t2",
        seen: { status: "todo" as const, notes: "" },
        link: { ...link, pageId: "p2" },
        status: "done" as const,
        notes: "from notion",
      },
    ],
    imports: [
      {
        pageId: "p9",
        module: "2. Async",
        title: "Tokio",
        status: "todo" as const,
        notes: "",
      },
      {
        pageId: "p10",
        module: "",
        title: "Cargo",
        status: "done" as const,
        notes: "",
      },
      {
        pageId: "p1",
        module: "",
        title: "Already linked",
        status: "todo" as const,
        notes: "",
      },
    ],
  }
  const applied = applySync(plan, result, TODAY, NOW)
  // t1 was "learning" in the app, not the "todo" the sync started from.
  assert.equal(applied.plan.topics[0].status, "learning")
  assert.equal(applied.plan.topics[1].status, "done")
  assert.equal(applied.plan.topics[1].notes, "from notion")
  assert.equal(applied.imported, 2)
  assert.equal(applied.completed, 2)
  assert.equal(
    applied.plan.topics.find((topic) => topic.title === "Tokio")!.moduleId,
    "m2"
  )
  assert.equal(applied.plan.modules.at(-1)!.title, "Added in Notion")
})

test("calendar: CRLF lines no longer than 75 bytes, text escaped", () => {
  const file = studyCalendar(
    {
      planId: "p",
      title:
        "Rust, async; the long way round to becoming fluent with lifetimes and traits",
      time: "07:30",
      dailyMinutes: 45,
      from: TODAY,
      until: "2027-01-10",
      milestones: [{ title: "Basics", date: "2026-12-31" }],
    },
    new Date(NOW)
  )
  const lines = file.split("\r\n")
  assert.ok(lines.every((line) => new TextEncoder().encode(line).length <= 75))
  assert.ok(file.includes("DTSTART:20261222T073000"))
  assert.ok(file.includes("RRULE:FREQ=DAILY;UNTIL=20270110T235959"))
  assert.ok(file.includes("DTEND;VALUE=DATE:20270101"))
  assert.ok(file.replace(/\r\n /g, "").includes("Rust\\, async\\; the long"))
})

test("models: free ones first for a Gemini key", () => {
  assert.equal(
    defaultModel("gemini", [
      { id: "gemini-3.6-pro" },
      { id: "gemini-3.5-flash-lite", freeTier: true },
    ]),
    "gemini-3.5-flash-lite"
  )
  assert.equal(
    defaultModel("openrouter", [{ id: "a:free" }, { id: "openrouter/free" }]),
    "openrouter/free"
  )
  assert.equal(defaultModel("groq", []), "")
})
