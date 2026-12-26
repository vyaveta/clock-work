import assert from "node:assert/strict"
import { test } from "node:test"
import type { RequestPath, Step } from "./requests"
import { mainRequest, searchRequests, treeOf } from "./steps"

const step = (name: string, kind: Step["kind"] = "item"): Step => ({
  name,
  kind,
})
const request = (path: string, steps: Step[], method = "GET"): RequestPath => ({
  method,
  path,
  file: 0,
  line: 1,
  steps,
  links: [],
})

/** Each step under the one that leads to it, as a person would see it. */
const drawn = (names: string, links: [number, number][]) =>
  treeOf({ steps: [...names].map((name) => step(name)), links }).map(
    ({ index, goesOn, also }) =>
      goesOn
        .map((more, at) =>
          at === goesOn.length - 1 ? (more ? "+" : "`") : more ? "|" : " "
        )
        .join("") +
      names[index] +
      (also.length ? ` (${also.map((at) => names[at]).join("")})` : "")
  )

test("each step stands under the one that leads to it", () => {
  assert.deepEqual(
    drawn("ABCDE", [
      [0, 1],
      [0, 3],
      [1, 2],
      [3, 4],
      [3, 2],
    ]),
    ["A", "+B", "|`C", "`D (C)", " `E"]
  )
  // C is used by both, and comes right after B, which led to it. E still belongs to B.
  assert.deepEqual(
    drawn("ABCE", [
      [0, 1],
      [0, 2],
      [1, 2],
      [1, 3],
    ]),
    ["A (C)", "`B", " +C", " `E"]
  )
  assert.deepEqual(drawn("A", []), ["A"])
  assert.deepEqual(drawn("AB", []), ["A", "B"])
})

test("the first one to look at gets to some data", () => {
  const all = [
    request("/health", [step("health")]),
    request("/orders", [step("a"), step("Order", "table")], "POST"),
    request("/about", [step("a"), step("b"), step("c")], "PAGE"),
  ]
  assert.equal(mainRequest(all)?.path, "/orders")
  assert.equal(mainRequest([]), null)
  assert.deepEqual(
    searchRequests(all, "page AB").map(({ path }) => path),
    ["/about"]
  )
  assert.equal(searchRequests(all, " ").length, 3)
})
