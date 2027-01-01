import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { clockOf, waveOf } from "./wave"

describe("the waves of a voice message", () => {
  it("has as many bars as asked, the loudest at 100", () => {
    const wave = waveOf(
      Array.from({ length: 400 }, (_, at) => (at === 200 ? 0.2 : 0.05))
    )
    assert.equal(wave.length, 40)
    assert.equal(Math.max(...wave), 100)
    assert.ok(wave.every((level) => level >= 0 && level <= 100))
  })
  it("copes with a very short one, with silence and with nothing", () => {
    assert.deepEqual(waveOf([0.1, 0.1]), [100, 100])
    assert.deepEqual(waveOf([0, 0, 0]), [0, 0, 0])
    assert.deepEqual(waveOf([]), [])
  })
  it("writes the time", () => {
    assert.equal(clockOf(7.9), "0:07")
    assert.equal(clockOf(102), "1:42")
  })
})
