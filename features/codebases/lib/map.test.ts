import assert from "node:assert/strict"
import { test } from "node:test"
import { graphOf } from "./graph"
import { mapOf, type MapBox } from "./map"
import { partsOf } from "./parts"
import { factsOf } from "./read"

const graphFrom = (files: Record<string, string>) =>
  graphOf(
    Object.entries(files).map(([path, text]) => ({
      path,
      lines: text.split("\n").length,
      size: text.length,
      hash: "",
      facts: factsOf(path, text),
    }))
  )
const keys = (rows: MapBox[][]) => rows.map((row) => row.map(({ key }) => key))

test("what is used goes under what uses it, and what is outside goes last", () => {
  const graph = graphFrom({
    "app.ts":
      'import { pay } from "./pay"\nimport { gone } from "./gone"\npay(gone)',
    "pay.ts":
      'import Stripe from "stripe"\nexport const pay = (x: unknown) => new Stripe("x")',
  })
  const { rows, lines, all } = mapOf(graph, partsOf(graph), { across: 4 })
  assert.deepEqual(keys(rows), [
    ["part:app.ts"],
    ["part:pay.ts"],
    ["service:Stripe"],
    ["missing:gone"],
  ])
  assert.deepEqual(
    lines.map(({ from, to, isLoose = false }) => [from, to, isLoose]),
    [
      ["part:app.ts", "part:pay.ts", false],
      ["part:pay.ts", "service:Stripe", false],
      ["part:app.ts", "missing:gone", true],
    ]
  )
  assert.equal(all.length, 3)
})

test("many things outside are put together, until someone asks for them", () => {
  const graph = graphFrom({
    "a.ts": Array.from(
      { length: 12 },
      (_, n) => `import { x${n} } from "./gone/x${n}"\nx${n}()`
    ).join("\n"),
    "b.ts": "export const b = 1",
  })
  const parts = partsOf(graph)
  const few = mapOf(graph, parts, { across: 4 })
  const last = few.rows.flat().at(-1)!
  assert.deepEqual(last, {
    key: "more:missing",
    kind: "more",
    of: "missing",
    count: 8,
  })
  // What isn't shown has no lines either.
  assert.equal(few.all.length, 4)
  const all = mapOf(graph, parts, { across: 4, all: new Set(["missing"]) })
  assert.equal(
    all.rows.flat().filter(({ kind }) => kind === "missing").length,
    12
  )
  assert.ok(all.rows.every((row) => row.length <= 5))
})
