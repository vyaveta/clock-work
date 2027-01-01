import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { niceTop } from "./scale"

describe("the top of a chart", () => {
  it("is a round number that everything fits under", () => {
    for (const most of [1, 9_999, 10_001, 1_250_000, 2_200_000, 99_999_999]) {
      const top = niceTop(most, "INR")
      assert.ok(top >= most, `${top} for ${most}`)
      assert.ok(top <= Math.max(10_000, most * 2), `${top} for ${most}`)
    }
    assert.equal(niceTop(1_250_000, "INR"), 2_000_000)
    assert.equal(niceTop(0, "JPY"), 100)
  })
})
