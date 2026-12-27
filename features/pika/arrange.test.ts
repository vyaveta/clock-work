import assert from "node:assert/strict"
import { test } from "node:test"
import {
  arrange,
  arrangeAll,
  inUse,
  reorder,
  turnOff,
  turnOn,
} from "./lib/arrange"
import type { SavedKey } from "./lib/chain"
import { COMMAND_IDS, COMMANDS, isForAdmins } from "./lib/commands"
import { respond } from "./lib/conversation"
import { ABILITIES, suggestionsFor } from "./lib/examples"
import { defaultSettings, readSettings, type Slot } from "./settings"

const used = (slots: Slot[]) =>
  inUse(slots)
    .map((slot) => slot.service)
    .join(" ")
const key = (type: string): SavedKey => ({
  id: type,
  name: type,
  type,
  hint: "",
})

test("a service that is turned on goes ahead of those that never run out", () => {
  let { speak } = defaultSettings()
  assert.equal(used(speak), "browser")
  speak = turnOn("speak", speak, "elevenlabs")
  assert.equal(used(speak), "elevenlabs browser")
  speak = turnOn("speak", speak, "gemini")
  assert.equal(used(speak), "elevenlabs gemini browser")
  speak = turnOn("speak", speak, "kokoro")
  assert.equal(used(speak), "elevenlabs gemini kokoro browser")
  assert.equal(speak.length, defaultSettings().speak.length)
  // Turning it on twice changes nothing.
  assert.equal(turnOn("speak", speak, "gemini"), speak)

  speak = turnOff(speak, "browser")
  assert.equal(used(speak), "elevenlabs gemini kokoro")
  assert.equal(
    used(turnOn("speak", speak, "browser")),
    "elevenlabs gemini kokoro browser"
  )
})

test("AIs line up in the order they are turned on", () => {
  let { think } = defaultSettings()
  think = turnOn("think", think, "groq")
  think = turnOn("think", think, "gemini")
  assert.equal(used(think), "groq gemini")
  assert.equal(used(reorder(think, 1, 0)), "gemini groq")
  assert.equal(used(reorder(think, 0, 5)), "groq gemini")
})

test("the keys someone has are put in a good order in one go", () => {
  const settings = defaultSettings()
  const keys = [key("GROQ"), key("GEMINI"), key("OPENAI"), key("GOOGLE_TTS")]
  const all = arrangeAll(settings, keys, { english: true })
  assert.equal(used(all.think), "gemini groq")
  assert.equal(used(all.listen), "groq gemini browser")
  assert.equal(used(all.speak), "gemini groq browser")
  // What could cost something is never turned on by itself.
  assert.ok(!/openai|google/.test(used(all.think) + used(all.speak)))
  // The result is a list like any other.
  assert.deepEqual(readSettings({ ...settings, ...all }).speak, all.speak)
})

test("voices that only speak English are left out for other languages", () => {
  const { speak } = defaultSettings()
  assert.equal(
    used(
      arrange("speak", speak, [key("GROQ")], { english: false, kokoro: true })
    ),
    "browser"
  )
  assert.equal(
    used(
      arrange("speak", speak, [key("GROQ")], { english: true, kokoro: true })
    ),
    "groq kokoro browser"
  )
})

test("what someone turned on by hand stays on", () => {
  let { speak, think } = defaultSettings()
  speak = turnOn("speak", speak, "google")
  speak = speak.map((slot) =>
    slot.service === "google" ? { ...slot, voice: "en-US-Wavenet-D" } : slot
  )
  think = turnOn("think", think, "openai")
  const keys = [key("GEMINI"), key("GOOGLE_TTS"), key("OPENAI")]
  const arranged = arrange("speak", speak, keys)
  assert.equal(used(arranged), "gemini google browser")
  assert.equal(
    arranged.find((slot) => slot.service === "google")?.voice,
    "en-US-Wavenet-D"
  )
  assert.equal(used(arrange("think", think, keys)), "gemini openai")
})

test("everything Pika can do is in the list people see", () => {
  const shown = ABILITIES.flatMap(({ commands }) => commands)
  // What has no example is only for an AI, on the way to something else.
  const known = COMMAND_IDS.filter((id) => COMMANDS[id].examples.length > 0)
  assert.deepEqual([...shown, "help"].sort(), known.sort())
})

test("every example works without an AI", () => {
  const canvas = [
    { id: "a", type: "MANUAL_TRIGGER" },
    { id: "b", type: "DELAY" },
    { id: "c", type: "GMAIL_SEND" },
  ]
  const examples = [
    ...COMMAND_IDS.flatMap((id) =>
      COMMANDS[id].examples.map((words) => ({
        words,
        id,
        path: "/workflows/w1",
      }))
    ),
    ...[
      "/workflows/w1",
      "/workflows",
      "/credentials",
      "/campaigns/learning",
      "/campaigns/learning/languages",
      "/campaigns/learning/languages/zh",
      "/campaigns/learning/languages/zh-Hant",
      "/campaigns/learning/codebases",
      "/campaigns/learning/codebases/abc",
      "/campaigns/quests",
      "/assets",
      "/browser",
      "/admin",
      "/settings",
    ].flatMap((path) =>
      suggestionsFor(path).map((words) => ({ words, id: null, path }))
    ),
  ]
  for (const { words, id, path } of examples) {
    const answered = respond(
      words,
      {
        path,
        canvas: /w1$/.test(path) ? canvas : null,
        isAdmin:
          /^\/(admin|browser)$/.test(path) || (id !== null && isForAdmins(id)),
        today: "2026-12-23",
      },
      null
    )
    // An AI would do more with some of these. Without one, the guess is what is done.
    const turn =
      answered.kind === "unsure" && answered.guess ? answered.guess : answered
    assert.equal(turn.kind, "do", `${words}: ${JSON.stringify(turn)}`)
    // What is on another page comes after opening that.
    if (turn.kind === "do" && id) assert.equal(turn.steps.at(-1)!.do, id, words)
  }
})
