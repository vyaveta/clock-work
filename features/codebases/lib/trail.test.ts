import assert from "node:assert/strict"
import { test } from "node:test"
import type { Graph } from "./graph"
import { EMPTY } from "./graph"
import { isThere, pickedKey, pickedOf } from "./targets"
import { trailOf } from "./trail"

const ids = (within: string) => trailOf(within).map(({ id }) => id)

test("the way into a box goes through its folders", () => {
  assert.deepEqual(ids(""), [""])
  assert.deepEqual(ids("src/auth/"), ["", "src/", "src/auth/"])
  assert.deepEqual(ids("src/auth/login.ts"), [
    "",
    "src/",
    "src/auth/",
    "src/auth/login.ts",
  ])
  assert.deepEqual(ids("src/*5"), ["", "src/", "src/*5"])
  assert.deepEqual(ids("*5"), ["", "*5"])
  assert.equal(trailOf("*5").at(-1)?.name, "the rest")
})

test("what is picked survives a link, and is let go when it is gone", () => {
  for (const key of [
    "service:Google Gemini",
    "missing:src/lib/db",
    "part:src/auth/",
    "item:src/a.ts#sign",
    "request:GET /a:b",
  ])
    assert.equal(pickedKey(pickedOf(key)!), key)
  assert.equal(pickedOf("nonsense"), null)
  const graph: Graph = {
    ...EMPTY,
    services: [{ name: "Stripe", about: "", by: [] }],
  }
  assert.ok(isThere(graph, { kind: "service", name: "Stripe" }))
  assert.ok(!isThere(graph, { kind: "missing", name: "x" }))
  assert.ok(!isThere(graph, { kind: "part", id: "src/" }))
})
