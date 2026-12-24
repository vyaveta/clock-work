import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { EDGE, keepInView, readPlace, toOffset, toPlace } from "./lib/position"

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
    assert.deepEqual(readPlace('{"right":1,"bottom":2}'), {
      right: 1,
      bottom: 2,
    })
    assert.deepEqual(readPlace('{"right":1,"top":2}'), { right: 1, top: 2 })
    for (const saved of [
      null,
      "",
      "nonsense",
      "null",
      '{"right":"1"}',
      '{"right":1}',
    ])
      assert.equal(readPlace(saved), null, String(saved))
  })

  it("measures from the nearer edge, so a box near the top opens downwards", () => {
    const pill = { width: 150, height: 42 }
    const place = toPlace({ right: 16, bottom: 598 }, pill, view)
    assert.deepEqual(place, { right: 16, top: 80 })
    assert.deepEqual(toOffset(place, pill, view), { right: 16, bottom: 598 })
    // Bigger, with its top where it was.
    assert.equal(toOffset(place, box, view).bottom + box.height + 80, 720)
    const low = { right: 16, bottom: 16 }
    assert.deepEqual(toPlace(low, pill, view), low)
  })
})
