import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { Node } from "@xyflow/react"
import { intoBlank, setUpHint, stepNamed, toNewSteps } from "./lib/canvas"
import { asksFirst, type Step } from "./lib/commands"
import { questionBefore } from "./lib/describe"

const node = (
  id: string,
  type: string,
  x = 0,
  data: Record<string, unknown> = {}
): Node => ({ id, type, position: { x, y: 0 }, data })

describe("steps on the canvas", () => {
  it("fills in what was said about them", () => {
    const [delay, schedule, gmail] = toNewSteps([
      { node: "DELAY", wait: "10 minutes" },
      { node: "SCHEDULE_TRIGGER", when: "every day at 9am" },
      { node: "GMAIL_SEND" },
    ])
    assert.ok(delay.data && Object.keys(delay.data).length)
    assert.ok(schedule.data && "schedule" in schedule.data)
    assert.equal(gmail.data, undefined)
  })

  it("leaves a time it can't read to the person", () => {
    assert.equal(
      toNewSteps([{ node: "DELAY", wait: "a while" }])[0].data,
      undefined
    )
  })

  it("finds a step by its name, its kind or how people call it", () => {
    const nodes = [
      node("a", "MANUAL_TRIGGER", 0),
      node("b", "GMAIL_SEND", 700),
      node("c", "GMAIL_SEND", 300),
      node("d", "DELAY", 500),
    ]
    for (const name of ["the delay", "Delay step", "DELAY", "my wait node"])
      assert.equal(stepNamed(name, nodes)?.id, "d", name)
    // Of two, the one furthest along the flow, or the first.
    assert.equal(stepNamed("gmail", nodes, "last")?.id, "b")
    assert.equal(stepNamed("gmail", nodes, "first")?.id, "c")
    assert.equal(stepNamed("slack", nodes), null)
  })
})

describe("a workflow described while one is open", () => {
  const steps = [{ node: "MANUAL_TRIGGER" }, { node: "GEMINI" }]
  const made: Step = { do: "create_workflow", with: { steps } }
  const blank = [{ id: "a", type: "INITIAL" }]

  it("goes into the open one while that is empty", () => {
    const added = { do: "add_steps", with: { steps } }
    assert.deepEqual(intoBlank(made, blank), added)
    assert.deepEqual(intoBlank(made, []), added)
  })
  it("is a new one otherwise", () => {
    const named: Step = { do: "create_workflow", with: { name: "News", steps } }
    const empty: Step = { do: "create_workflow", with: {} }
    assert.equal(intoBlank(made, null), made)
    assert.equal(intoBlank(made, [...blank, { id: "b", type: "DELAY" }]), made)
    assert.equal(intoBlank(named, blank), named)
    assert.equal(intoBlank(empty, blank), empty)
  })
})

describe("what is left to set up", () => {
  const start = node("s", "MANUAL_TRIGGER")
  const ready = node("d", "DELAY", 0, { value: 10 })
  const gmail = node("g", "GMAIL_SEND")

  it("says nothing about steps that are ready", () => {
    assert.equal(setUpHint([start, ready]), null)
  })
  it("names the ones that are not, when some are", () => {
    assert.match(
      setUpHint([ready, gmail])!,
      /^Double-click .*Gmail.* to set it up$/
    )
    assert.equal(setUpHint([gmail]), "Double-click it to set it up")
    assert.equal(
      setUpHint([gmail, node("x", "SLACK_MESSAGE")]),
      "Double-click each one to set it up"
    )
  })
})

describe("asking first", () => {
  it("asks before anything runs or is saved, not before looking at things", () => {
    assert.ok(asksFirst({ do: "run_workflow", with: {} }))
    assert.ok(asksFirst({ do: "save_workflow", with: {} }))
    assert.ok(!asksFirst({ do: "open_page", with: { page: "/credentials" } }))
  })
  it("says everything it is about to do", () => {
    assert.match(
      questionBefore([
        { do: "save_workflow", with: {} },
        { do: "run_workflow", with: { name: "Invoices" } },
      ]),
      /^Save .* and run .*Invoices.*\?$/
    )
  })
})
