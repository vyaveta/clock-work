import assert from "node:assert/strict"
import { test } from "node:test"
import { readPlanStart } from "./plan-start"

const read = (query: string) => readPlanStart(new URLSearchParams(query))

test("a link fills in a new plan", () => {
  assert.deepEqual(
    read(
      "new=1&subject=Python&hours=5&level=beginner&depth=deep&by=2027-06-30&goal=Get+a+job"
    ),
    {
      subject: "Python",
      hours: 5,
      level: "beginner",
      depth: "deep",
      targetDate: "2027-06-30",
      goal: "Get a job",
    }
  )
})

test("without new=1 it is the page as usual", () => {
  assert.equal(read(""), null)
  assert.equal(read("subject=Python"), null)
})

test("what can't be used is left out", () => {
  const start = read("new=1&hours=500&level=constructor&depth=x&by=soon")
  assert.deepEqual(start, {
    subject: "",
    goal: "",
    hours: undefined,
    level: undefined,
    depth: undefined,
    targetDate: undefined,
  })
  assert.equal(read(`new=1&subject=${"a".repeat(500)}`)?.subject.length, 200)
})
