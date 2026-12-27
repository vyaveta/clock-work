import assert from "node:assert/strict"
import { test } from "node:test"
import type { LiveWatch } from "@/features/pika/client/live"
import type { Link } from "@/features/pika/lib/chain"
import { createViva, type VivaEnv } from "./components/viva-session"
import { toVivaReport } from "./lib/content"
import { canMark, turnsOf } from "./lib/viva"
import type { VivaLine } from "./types"

const made = { id: "r1", model: "m", createdAt: "2026-12-27T10:00:00.000Z" }
const raw = (marks: [answer: string, score: number][]) => ({
  summary: "Some of it.",
  answers: marks.map(([answer, score], index) => ({
    question: `Q${index + 1}`,
    answer,
    score,
    feedback: "ok",
    better: "so",
  })),
  strengths: ["a"],
  mistakes: ["Said X. It is Y."],
  improvements: ["b"],
  nextSteps: [],
})
const you = (text: string): VivaLine => ({ who: "you", text })
const pika = (text: string): VivaLine => ({ who: "pika", text })

test("the mark is the average, and no answer gets nothing", () => {
  const report = toVivaReport(
    raw([
      ["A thing.", 9],
      ["", 8],
      ["Never.", 4],
    ]),
    made
  )!
  assert.deepEqual(
    report.answers.map((item) => item.score),
    [9, 0, 4]
  )
  assert.equal(report.score, 4)
  assert.deepEqual(report.mistakes, ["Said X. It is Y."])
})

test("marks stay between 0 and 10, and nothing marked is no report", () => {
  const report = toVivaReport(
    raw([
      ["a", 85],
      ["b", -2],
    ]),
    made
  )!
  assert.deepEqual(
    report.answers.map((item) => item.score),
    [10, 0]
  )
  assert.equal(toVivaReport(raw([]), made), null)
})

test("what was said, as questions with their answers", () => {
  const said = [
    you("Hello?"),
    pika("Hi."),
    pika("What is it?"),
    you("A thing."),
    you("Or two."),
    pika("Why?"),
  ]
  assert.deepEqual(turnsOf(said), [
    { question: "Hi. What is it?", answer: "A thing. Or two." },
  ])
  assert.equal(canMark(said), false)
  assert.equal(canMark([...said, you("Because.")]), true)
})

const settled = () => new Promise<void>((done) => setTimeout(done, 2))
const LIVE = { service: { id: "gemini", name: "Gemini Live" } } as Link

/** A call with stand-ins for the services. `words` is what the person says next: null while they are quiet. */
function room({ live = null }: { live?: Link | string | null } = {}) {
  const world = {
    live,
    fails: false,
    spoken: [] as string[],
    marked: [] as VivaLine[][],
    typed: [] as string[],
    muted: false,
    ended: 0,
    cancelled: 0,
    failed: 0,
    music: true,
    said: [] as VivaLine[],
    watch: null as LiveWatch | null,
    hear: null as ((words: string) => void) | null,
  }
  const env: VivaEnv = {
    live: () => world.live,
    callLive(_link, said, watch) {
      world.said = said
      world.watch = watch
      return {
        say: (words) => world.typed.push(words),
        mute: (on) => {
          world.muted = on
        },
        end: () => {
          world.ended++
        },
      }
    },
    onLiveFail: () => {
      world.failed++
    },
    ready: async () => {},
    speak: async (text) => {
      world.spoken.push(text)
    },
    quiet: () => {},
    listen: () => {
      let settle: (words: string) => void = () => {}
      const words = new Promise<string>((resolve) => {
        settle = resolve
      })
      world.hear = settle
      return {
        words,
        finish: () => {},
        cancel: () => {
          world.cancelled++
          settle("")
        },
      }
    },
    ask: async (said) => {
      if (world.fails) throw new Error("Busy.")
      return { reaction: "Ok.", question: `Q${turnsOf(said).length + 1}` }
    },
    mark: async (said) => {
      world.marked.push(said)
      if (world.fails) throw new Error("Busy.")
      return toVivaReport(raw([["a", 8]]), made)!
    },
    hush: (on) => {
      world.music = !on
    },
  }
  return { viva: createViva(env), world }
}

test("live: Pika leads, and the report comes after its goodbye", async () => {
  const { viva, world } = room({ live: LIVE })
  viva.start()
  const watch = world.watch!
  watch.onPhase("listening")
  watch.onPhase("speaking")
  watch.onSaid("Hi. What ", false)
  watch.onSaid("is it?", false)
  watch.onSaid("", true)
  watch.onPhase("listening")
  assert.equal(world.music, false)
  watch.onHeard("A ", false)
  watch.onHeard("thing.", false)
  watch.onHeard("", true)
  assert.match(await watch.onCall("finish_exam", {}), /at least 2/)
  watch.onSaid("Why?", false)
  watch.onSaid("", true)
  assert.ok(viva.say("x² = 4"))
  assert.deepEqual(world.typed, ["x² = 4"])
  assert.deepEqual(viva.state().said, [
    pika("Hi. What is it?"),
    you("A thing."),
    pika("Why?"),
    you("x² = 4"),
  ])

  assert.match(await watch.onCall("finish_exam", {}), /over/)
  watch.onPhase("speaking")
  watch.onSaid("Thanks!", false)
  watch.onSaid("", true)
  // It can still be heard.
  assert.equal(viva.state().stage, "call")
  watch.onPhase("listening")
  assert.equal(viva.state().stage, "marking")
  assert.equal(world.ended, 1)
  assert.equal(world.music, true)
  await settled()
  assert.equal(viva.state().report?.score, 8)
  assert.equal(world.marked[0].length, 5)
})

test("live: a lost call is on hold, and goes on from what was said", async () => {
  const { viva, world } = room({ live: LIVE })
  viva.start()
  world.watch!.onSaid("What is it?", true)
  world.watch!.onHeard("A thing.", true)
  world.watch!.onEnd({ reason: "busy", message: "Lost." })
  assert.equal(viva.state().stage, "held")
  assert.equal(viva.state().trouble, "Lost.")
  assert.equal(world.failed, 1)
  viva.resume()
  assert.deepEqual(world.said, [pika("What is it?"), you("A thing.")])
  viva.mute(true)
  assert.equal(world.muted, true)
})

test("a live voice that can't be used is never swapped without asking", async () => {
  const { viva, world } = room({ live: "It has run out." })
  viva.start()
  await settled()
  assert.equal(viva.state().stage, "held")
  assert.equal(viva.state().trouble, "It has run out.")
  assert.deepEqual(world.spoken, [])
  viva.resume(true)
  await settled()
  assert.deepEqual(world.spoken, ["Ok. Q1"])
})

test("without live: asks, listens by itself, and marks after five", async () => {
  const { viva, world } = room()
  viva.start()
  for (let at = 1; at <= 5; at++) {
    await settled()
    assert.equal(world.spoken.at(-1), `Ok. Q${at}`)
    if (at === 3) assert.ok(viva.say("√2"))
    else world.hear!("Because.")
  }
  await settled()
  assert.equal(world.marked.length, 1)
  assert.equal(turnsOf(world.marked[0]).length, 5)
  assert.equal(viva.state().stage, "report")
})

test("without live: silence turns the microphone off, and on again it listens", async () => {
  const { viva, world } = room()
  viva.start()
  await settled()
  world.hear!("")
  await settled()
  world.hear!("")
  await settled()
  assert.equal(viva.state().muted, true)
  assert.match(viva.state().trouble, /didn't hear/)
  viva.mute(false)
  world.hear!("Here.")
  await settled()
  assert.equal(world.spoken.at(-1), "Ok. Q2")
})

test("on hold nobody listens, and it asks the open question again", async () => {
  const { viva, world } = room()
  viva.start()
  await settled()
  viva.hold()
  assert.equal(world.cancelled, 1)
  await settled()
  assert.equal(viva.state().stage, "held")
  assert.equal(viva.state().said.length, 1)
  viva.resume()
  await settled()
  assert.deepEqual(world.spoken, ["Ok. Q1", "Ok. Q1"])
})

test("a report that failed is tried again, and a short call gets none", async () => {
  const { viva, world } = room()
  viva.start()
  await settled()
  world.hear!("a")
  await settled()
  world.hear!("b")
  await settled()
  world.fails = true
  viva.finish()
  await settled()
  assert.equal(viva.state().trouble, "Busy.")
  assert.equal(viva.state().over, true)
  world.fails = false
  viva.finish()
  await settled()
  assert.ok(viva.state().report)

  viva.start()
  await settled()
  viva.finish()
  assert.equal(viva.state().stage, "lobby")
  assert.match(viva.state().trouble, /too short/)
  assert.equal(world.marked.length, 2)
})
