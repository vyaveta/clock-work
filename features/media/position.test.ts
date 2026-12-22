import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { EDGE, keepInView, readOffset } from "./lib/position"

const box = { width: 356, height: 232 }
const view = { width: 1280, height: 720 }

describe("where a floating box sits", () => {
  it("leaves a position that fits as it is", () => {
    const at = { right: 100, bottom: 100 }
    assert.deepEqual(keepInView(at, box, view), at)
  })

  it("brings a box dragged off any side back on screen", () => {
    assert.deepEqual(keepInView({ right: -500, bottom: -500 }, box, view), {
      right: EDGE,
      bottom: EDGE,
    })
    assert.deepEqual(keepInView({ right: 5000, bottom: 5000 }, box, view), {
      right: 1280 - 356 - EDGE,
      bottom: 720 - 232 - EDGE,
    })
  })

  it("keeps a box bigger than the screen at the edge", () => {
    const small = { width: 320, height: 200 }
    assert.deepEqual(keepInView({ right: 100, bottom: 100 }, box, small), {
      right: EDGE,
      bottom: EDGE,
    })
  })

  it("reads only a saved position that is one", () => {
    assert.deepEqual(readOffset('{"right":1,"bottom":2}'), {
      right: 1,
      bottom: 2,
    })
    for (const saved of [null, "", "nonsense", "null", '{"right":"1"}'])
      assert.equal(readOffset(saved), null, String(saved))
  })
})
