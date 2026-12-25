import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { draftShape } from "./lib/draft"
import { readQuest, readQuickAdd, readWhen, whenOf } from "./lib/quick-add"

const CLOCK = { today: "2026-12-24", time: "14:00" } // a Thursday
const read = (text: string) => {
  const draft = readQuickAdd(text, CLOCK)
  if (draft) assert.ok(draftShape.safeParse(draft).success, text)
  return draft && `${draft.title} | ${whenOf(draft, CLOCK.today)}`
}

describe("adding something in one line", () => {
  const cases: [string, string | null][] = [
    ["call mom tomorrow 5pm", "Call mom | tomorrow, 17:00"],
    [
      "Remind me to apply for jobs every weekday at 9",
      "Apply for jobs | on weekdays, 09:00",
    ],
    ["apply for jobs every weekday", "Apply for jobs | on weekdays"],
    ["dentist on Friday at 10:30", "Dentist | tomorrow, 10:30"],
    [
      "gym every Monday and Thursday evening",
      "Gym | every Monday and Thursday, 18:00",
    ],
    [
      "Gym on mondays and thursdays at 7am",
      "Gym | every Monday and Thursday, 07:00",
    ],
    ["buy milk", "Buy milk | no day yet"],
    ["submit essay by 15 January", "Submit essay | 15 Jan 2027"],
    [
      "submit the essay on January 15th at 23:59",
      "Submit the essay | 15 Jan 2027, 23:59",
    ],
    ["pay rent on the 1st", "Pay rent | 1 Jan 2027"],
    ["finish homework tonight", "Finish homework | today, 20:00"],
    ["remind me to call mom at 6pm", "Call mom | today, 18:00"],
    ["remind me to call mom at 9am", "Call mom | tomorrow, 09:00"],
    ["in 2 hours take the pizza out", "Take the pizza out | today, 16:00"],
    ["read 20 pages every day", "Read 20 pages | every day"],
    ["read about 20 pages", "Read about 20 pages | no day yet"],
    [
      "next monday send the CV to Node.js GmbH",
      "Send the CV to Node.js GmbH | Monday",
    ],
    ["book driving lesson next week", "Book driving lesson | Monday"],
    ["visit grandma this weekend", "Visit grandma | Saturday"],
    ["renew passport in 3 weeks", "Renew passport | 14 Jan 2027"],
    [
      "call mom tomorrow about the party",
      "Call mom about the party | tomorrow",
    ],
    ["pay the bill by the end of the month", "Pay the bill | 31 Dec"],
    [
      "study for C++ exam 2027-01-10 at 8:00",
      "Study for C++ exam | 10 Jan 2027, 08:00",
    ],
    [
      "take medicine every day at 8 in the evening",
      "Take medicine | every day, 20:00",
    ],
    [
      "wish Anna a happy birthday on 3 March",
      "Wish Anna a happy birthday | 3 Mar 2027",
    ],
    ["tomorrow", null],
    ["", null],
  ]
  for (const [text, expected] of cases)
    it(`reads “${text}”`, () => assert.equal(read(text), expected))

  it("takes what and when apart, as an AI gives them", () => {
    const read = (what: string, when?: string) => {
      const draft = readQuest({ what, when }, CLOCK)
      return draft && `${draft.title} | ${whenOf(draft, CLOCK.today)}`
    }
    assert.equal(
      read("Zahnarzt anrufen", "2027-01-08 10:00"),
      "Zahnarzt anrufen | 8 Jan 2027, 10:00"
    )
    // A word that is a day in English stays in what it is.
    assert.equal(
      read("Tidy up after Friday prayers", "every weekday at 9:00"),
      "Tidy up after Friday prayers | on weekdays, 09:00"
    )
    assert.equal(read("Call mom"), "Call mom | no day yet")
    // A day it can't read stays in the text, so that it isn't lost.
    assert.equal(
      read("Mama anrufen", "nächste Woche"),
      "Mama anrufen nächste Woche | no day yet"
    )
    assert.equal(read("", "tomorrow"), null)
  })

  it("takes an answer to “When?”", () => {
    assert.deepEqual(readWhen("tomorrow at 5pm", CLOCK), {
      due: "2026-12-25",
      time: "17:00",
    })
    assert.deepEqual(readWhen("next Friday", CLOCK), {
      due: "2027-01-01",
      time: null,
    })
    assert.equal(readWhen("call mom tomorrow", CLOCK), null)
    assert.equal(readWhen("no idea", CLOCK), null)
  })
})
