import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { choiceOf, listDevices, picks } from "./lib/devices"

const PHONE =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"
const LAPTOP =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
const at = (hour: number) => new Date(Date.UTC(2026, 11, 24, hour))

const phone = { id: "s-phone", userAgent: PHONE, updatedAt: at(9) }
const laptop = { id: "s-laptop", userAgent: LAPTOP, updatedAt: at(12) }
const onPhone = {
  id: "p-phone",
  sessionId: "s-phone",
  userAgent: PHONE,
  createdAt: at(8),
}
const old = { id: "p-old", sessionId: null, userAgent: null, createdAt: at(1) }

describe("someone's devices", () => {
  it("are one list out of sign-ins and push", () => {
    const devices = listDevices(
      [laptop, phone],
      [onPhone, old],
      undefined,
      "s-phone"
    )
    assert.deepEqual(
      devices.map(({ name, current, push, chosen, mobile }) => [
        name,
        current,
        push,
        chosen,
        mobile,
      ]),
      [
        ["Chrome on Android", true, true, true, true],
        ["Chrome on Windows", false, false, true, false],
        ["Another browser", false, true, true, false],
      ]
    )
    // Nothing was chosen yet, so nothing is new.
    assert.ok(devices.every(({ isNew }) => !isNew))
  })

  it("are one where push was turned on before sign-ins were noted", () => {
    const loose = { ...onPhone, id: "p-loose", sessionId: null }
    const shown = (
      signIns: (typeof phone)[],
      push: (typeof loose)[],
      here = "s-laptop"
    ) =>
      listDevices(signIns, push, undefined, here).map(
        ({ session, subscription }) => [session, subscription]
      )
    assert.deepEqual(shown([laptop, phone], [loose]), [
      ["s-laptop", null],
      ["s-phone", "p-loose"],
    ])
    // With two of the same kind it could be either.
    const other = { ...phone, id: "s-other", updatedAt: at(3) }
    assert.deepEqual(shown([laptop, phone, other], [loose]), [
      ["s-laptop", null],
      ["s-phone", null],
      [null, "p-loose"],
      ["s-other", null],
    ])
    // The one that is asking would know.
    assert.deepEqual(shown([laptop, phone], [loose], "s-phone"), [
      ["s-phone", null],
      ["s-laptop", null],
      [null, "p-loose"],
    ])
  })

  it("show a sign-in that came later", () => {
    const choice = choiceOf(
      { all: false, sessions: ["s-phone"], subscriptions: [] },
      [phone],
      [onPhone]
    )
    assert.deepEqual(choice, {
      all: false,
      sessions: ["s-phone"],
      subscriptions: ["p-phone"],
      known: ["s-phone"],
    })
    const [first, second] = listDevices(
      [phone, laptop],
      [onPhone],
      choice,
      "s-laptop"
    )
    assert.deepEqual(
      [first.session, first.chosen, first.isNew],
      ["s-laptop", false, true]
    )
    assert.deepEqual(
      [second.session, second.chosen, second.isNew],
      ["s-phone", true, false]
    )
    // With "all" it simply gets them too.
    const all = choiceOf(
      { all: true, sessions: [], subscriptions: [] },
      [phone],
      [onPhone]
    )
    assert.ok(
      listDevices([phone, laptop], [onPhone], all, "s-laptop").every(
        ({ chosen, isNew }) => chosen && !isNew
      )
    )
  })

  it("only count when they are theirs", () => {
    assert.deepEqual(
      choiceOf(
        {
          all: false,
          sessions: ["s-other"],
          subscriptions: ["p-other", "p-old"],
        },
        [phone],
        [onPhone, old]
      ),
      { all: false, sessions: [], subscriptions: ["p-old"], known: ["s-phone"] }
    )
  })
})

describe("where a reminder goes", () => {
  const choice = {
    all: false,
    sessions: ["s-laptop"],
    subscriptions: ["p-phone"],
    known: [],
  }
  it("is what was chosen, also after a new sign-in in the same browser", () => {
    assert.ok(picks(undefined, { session: null, subscription: "p-old" }))
    assert.ok(picks(choice, { session: "s-new", subscription: "p-phone" }))
    // Push was turned on there only after it was chosen.
    assert.ok(picks(choice, { session: "s-laptop", subscription: "p-new" }))
    assert.equal(picks(choice, { session: null, subscription: "p-old" }), false)
  })
})
