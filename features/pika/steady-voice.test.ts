import assert from "node:assert/strict"
import { test } from "node:test"
import { createSteadyVoice, type SteadyEnv } from "./client/steady-voice"
import type { Failure, Link } from "./lib/chain"
import { serviceFor, type ServiceId } from "./services"

const link = (id: ServiceId, voice: string | null = null): Link => {
  const service = serviceFor("speak", id)!
  return {
    service,
    slot: { service: id, on: true, credentialId: null, model: null, voice },
    key: service.credential
      ? { id: "k", name: "Key", type: service.credential, hint: "" }
      : null,
    problem: null,
  }
}

function setUp(links: Link[], more: Partial<SteadyEnv> = {}) {
  const said: string[] = []
  const failing = new Map<ServiceId, Failure>()
  const world = { links, best: "Aria" as string | null, hushed: false }
  const voice = createSteadyVoice({
    ready: async () => {},
    links: () => world.links,
    deviceVoice: (picked) => picked ?? world.best,
    manner: () => ({ language: "en-US", speed: 1 }),
    warm: () => {},
    speak: (text, walk) => {
      const [only] = walk.links
      assert.equal(walk.links.length, 1)
      const failure = failing.get(only.service.id)
      said.push(`${only.service.id}/${only.slot.voice}: ${text}`)
      if (failure) walk.onFail(only, failure, null)
      return { done: Promise.resolve(), stop: () => {} }
    },
    onFail: (failed) => {
      world.links = world.links.filter(
        ({ service }) => service !== failed.service
      )
    },
    hush: (on) => {
      world.hushed = on
    },
    alone: () => {},
    ...more,
  })
  return { voice, said, failing, world }
}

test("the device's voice stays, also when better ones turn up later", async () => {
  const { voice, said, world } = setUp([link("browser")])
  await voice.begin()
  await voice.say("One")
  world.best = "Natural"
  await voice.say("Two")
  assert.deepEqual(said, ["browser/Aria: One", "browser/Aria: Two"])
  await voice.begin()
  await voice.say("Three")
  assert.equal(said.at(-1), "browser/Natural: Three")
})

test("the voice waits for the settings", async () => {
  const { voice, said, world } = setUp([link("browser")], {
    ready: async () => {
      world.links = [link("gemini", "Puck")]
    },
  })
  await voice.say("Hello")
  assert.deepEqual(said, ["gemini/Puck: Hello"])
})

test("one that fails gives way once, and doesn't come back", async () => {
  const both = [link("gemini", "Kore"), link("groq", "troy")]
  const { voice, said, failing, world } = setUp(both)
  await voice.begin()
  await voice.say("One")
  failing.set("gemini", { reason: "busy", message: "Busy." })
  await voice.say("Two")
  assert.match(voice.state().note, /Gemini.*switched to Groq/)
  // A minute later the first one could speak again.
  failing.clear()
  world.links = both
  await voice.say("Three")
  assert.deepEqual(said, [
    "gemini/Kore: One",
    "gemini/Kore: Two",
    "groq/troy: Two",
    "groq/troy: Three",
  ])
  assert.equal(voice.state().speaking, false)
  assert.equal(world.hushed, false)
})

test("a service that is asked over the network takes the text in one go", async () => {
  let whole: boolean | undefined
  const { voice } = setUp([link("elevenlabs", "x")], {
    speak: (_, walk) => {
      whole = !walk.links[0].service.bySentence
      return { done: Promise.resolve(), stop: () => {} }
    },
  })
  await voice.say("One. Two.")
  assert.equal(whole, true)
})

test("what was stopped before it began isn't said", async () => {
  const { voice, said, world } = setUp([link("browser")])
  const saying = voice.say("One")
  voice.stop()
  await saying
  assert.deepEqual(said, [])
  assert.equal(world.hushed, false)
})
