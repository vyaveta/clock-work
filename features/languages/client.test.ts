import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { createClock } from "./client/clock"
import { createConversation } from "./client/conversation"
import { createRound } from "./client/round"
import { createStudy, type StudyEnv } from "./client/study"
import { createVoice, type VoiceEnv } from "./client/voice"
import type { Question } from "./lib/exercises"
import type {
  Extras,
  Phrase,
  Recording,
  StudyCard,
  TalkReply,
  TalkTurn,
} from "./types"

const MINUTE = 60_000

/** Until nothing goes on any more. */
const quiet = async () => {
  for (let i = 0; i < 20; i++)
    await new Promise<void>((done) => setTimeout(done))
}

const card = (text: string, more: Partial<StudyCard> = {}): StudyCard => ({
  word: { text, reading: "", kinds: ["noun"], meanings: [text] },
  review: null,
  learnedOn: null,
  lapses: 0,
  own: false,
  ...more,
})

describe("the clock", () => {
  it("gives out whole minutes, and keeps the rest for later", () => {
    let now = 0
    const clock = createClock(() => now)
    now += 0.75 * MINUTE
    clock.tick()
    now += 0.75 * MINUTE
    assert.equal(clock.take(), 1)
    now += 0.5 * MINUTE
    assert.equal(clock.take(), 1)
    assert.equal(clock.take(), 0)
  })

  it("doesn't count the time someone was away", () => {
    let now = 0
    const clock = createClock(() => now)
    now += 45 * MINUTE
    assert.equal(clock.take(), 1)
  })

  it("takes back what could not be saved", () => {
    let now = 0
    const clock = createClock(() => now)
    now += MINUTE
    clock.back(clock.take())
    assert.equal(clock.take(), 1)
  })
})

describe("saying something", () => {
  const recorded = (...urls: string[]): Recording => ({
    urls,
    by: "Ada",
    license: "CC0",
    licenseUrl: "",
    page: "",
  })

  function setup({
    broken = [] as string[],
    device = true,
    service = false,
  } = {}) {
    const heard: string[] = []
    let hold: Promise<void> | null = null
    const env: VoiceEnv = {
      async play(urls, rate) {
        heard.push(`play ${urls.join("+")} ${rate}`)
        if (urls.some((url) => broken.includes(url))) throw new Error("gone")
      },
      device: async () =>
        device
          ? async (text, rate, signal) => {
              heard.push(`voice ${text} ${rate}`)
              if (hold)
                await Promise.race([
                  hold,
                  new Promise<void>((done) =>
                    signal.addEventListener("abort", () => done())
                  ),
                ])
            }
          : null,
      service: async (text) => {
        if (service) heard.push(`service ${text}`)
        return service
      },
      hush: (on) => heard.push(on ? "hush" : "unhush"),
      alone: () => {},
    }
    return {
      voice: createVoice(env),
      heard,
      /** The device goes on and on. */
      hold: () => (hold = new Promise(() => {})),
      said: () => heard.filter((one) => !/hush/.test(one)),
    }
  }

  it("prefers somebody's recording, and turns the music down for it", async () => {
    const { voice, heard } = setup()
    assert.equal(
      await voice.say({ text: "casa", recording: recorded("casa.mp3") }),
      true
    )
    assert.deepEqual(heard, ["hush", "play casa.mp3 1", "unhush"])
    assert.deepEqual(voice.state(), { saying: null, mute: false })
  })

  it("does without a recording that can't be played, and doesn't try it again", async () => {
    const { voice, said } = setup({ broken: ["casa.mp3"] })
    const casa = { text: "casa", recording: recorded("casa.mp3") }
    await voice.say(casa)
    await voice.say({ ...casa, slow: true })
    assert.deepEqual(said(), [
      "play casa.mp3 1",
      "voice casa 0.9",
      "voice casa 0.6",
    ])
  })

  it("puts a word together from its syllables when nothing else can say it", async () => {
    const parts = { text: "学习", recording: recorded("xue2.mp3", "xi2.mp3") }
    const withVoice = setup()
    await withVoice.voice.say(parts)
    assert.deepEqual(withVoice.said(), ["voice 学习 0.9"])
    const withService = setup({ device: false, service: true })
    await withService.voice.say(parts)
    assert.deepEqual(withService.said(), ["service 学习"])
    const without = setup({ device: false })
    assert.equal(await without.voice.say(parts), true)
    assert.deepEqual(without.said(), ["play xue2.mp3+xi2.mp3 1"])
  })

  it("says so when nothing can", async () => {
    const { voice } = setup({ device: false })
    assert.equal(await voice.say({ text: "casa" }), false)
    assert.equal(voice.state().mute, true)
  })

  it("stops what is being said for the next word", async () => {
    const { voice, heard, hold } = setup()
    hold()
    const first = voice.say({ text: "uno" })
    await quiet()
    assert.equal(voice.state().saying, "uno")
    void voice.say({ text: "dos" })
    assert.equal(await first, true)
    await quiet()
    assert.equal(voice.state().saying, "dos")
    voice.stop()
    assert.equal(voice.state().saying, null)
    // As often on as off.
    assert.deepEqual(
      heard.filter((one) => /hush/.test(one)),
      ["hush", "unhush", "hush", "unhush"]
    )
  })
})

describe("studying", () => {
  function setup(
    cards: { due?: StudyCard[]; fresh?: StudyCard[] },
    { failing = 0, gone = false } = {}
  ) {
    const log: string[] = []
    let now = 0
    let left = failing
    const env: StudyEnv = {
      today: "2026-12-24",
      async grade(text, answer, minutes) {
        if (left-- > 0) throw new Error(gone ? "gone" : "offline")
        log.push(`${text} ${answer}${minutes ? ` ${minutes} min` : ""}`)
      },
      async addTime(minutes) {
        log.push(`time ${minutes}`)
      },
      async extras(words, only) {
        log.push(`look up ${only} of ${words.join(" ")}`)
        const found: Extras =
          only === "sentences" ? { sentences: [] } : { recording: null }
        return Object.fromEntries(words.map((text) => [text, found]))
      },
      done: () => log.push("done"),
      again: () => !gone,
      now: () => now,
      wait: async () => {},
    }
    const study = createStudy(
      { due: cards.due ?? [], fresh: cards.fresh ?? [], more: 0 },
      env
    )
    return {
      study,
      log,
      saved: () => log.filter((line) => !line.startsWith("look up")),
      pass: (minutes: number) => (now += minutes * MINUTE),
    }
  }
  const review = { stage: 0, due: "2026-12-24", last: "2026-12-23" }

  it("goes on at once, and saves behind it", async () => {
    const { study, saved, pass } = setup({
      due: [card("uno", { review }), card("dos", { review })],
    })
    study.show()
    assert.equal(study.state().shown, true)
    pass(1)
    study.answer("knew")
    // The next card is there before anything is saved.
    assert.equal(study.state().shown, false)
    assert.equal(study.current()?.card.word.text, "dos")
    study.answer("knew")
    assert.equal(study.current(), null)
    await quiet()
    assert.deepEqual(saved(), ["uno knew 1 min", "dos knew", "done"])
    assert.equal(study.state().cards.get("uno")!.review!.due, "2026-12-27")
  })

  it("looks up what the next cards need, and each only once", async () => {
    const { study, log } = setup({
      fresh: ["a", "b", "c", "d"].map((text) => card(text)),
      due: [card("known", { review, sentences: [], recording: null })],
    })
    await quiet()
    assert.deepEqual(log, [
      "look up recordings of a b c d",
      "look up sentences of a b c",
      "look up sentences of d",
    ])
    const { sentences, recording } = study.state().cards.get("a")!
    assert.deepEqual([sentences, recording], [[], null])
  })

  it("sends an answer again when it didn't arrive", async () => {
    const { study, saved } = setup(
      { due: [card("uno", { review }), card("dos", { review })] },
      { failing: 2 }
    )
    study.answer("missed")
    study.answer("knew")
    await quiet()
    assert.deepEqual(saved().slice(0, 2), ["uno missed", "dos knew"])
    assert.equal(study.state().unsaved, 0)
  })

  it("keeps answers that can't be saved until it is tried again", async () => {
    const { study, saved } = setup(
      { due: [card("uno", { review })] },
      { failing: 3 }
    )
    study.answer("knew")
    await quiet()
    assert.equal(study.state().unsaved, 1)
    assert.deepEqual(saved(), [])
    study.retry()
    await quiet()
    assert.equal(study.state().unsaved, 0)
    assert.deepEqual(saved(), ["uno knew", "done"])
  })

  it("lets go of a word that isn't there any more", async () => {
    const { study, saved } = setup(
      { due: [card("uno", { review }), card("dos", { review })] },
      { failing: 1, gone: true }
    )
    study.answer("knew")
    study.answer("knew")
    await quiet()
    assert.deepEqual(saved(), ["dos knew", "done"])
  })

  it("saves the rest of the time when someone leaves", async () => {
    const { study, saved, pass } = setup({ due: [card("uno", { review })] })
    pass(0.8)
    study.end()
    study.end()
    await quiet()
    assert.deepEqual(saved(), ["time 1"])
  })
})

describe("a round of practice", () => {
  const question = (text: string, kind: Question["kind"]) =>
    ({ kind, card: card(text) }) as Question

  function setup(questions: Question[], failing = false) {
    const saved: string[] = []
    let now = 0
    const round = createRound(questions, {
      async save(missed, minutes) {
        if (failing) throw new Error("offline")
        saved.push(`${missed.join(" ")} ${minutes}`)
      },
      now: () => now,
    })
    return {
      round,
      saved,
      pass: (minutes: number) => (now += minutes * MINUTE),
      fail: (value: boolean) => (failing = value),
    }
  }

  it("counts what was right, and keeps the words that went wrong", async () => {
    const { round, saved, pass } = setup([
      question("uno", "type"),
      question("dos", "meaning"),
      question("tres", "say"),
    ])
    round.answer({ right: true })
    // A second answer to the same question comes too late.
    round.answer({ right: false })
    pass(1)
    round.next()
    round.answer({ right: false })
    round.next()
    // Being misheard isn't forgetting.
    round.answer({ right: false })
    round.next()
    await quiet()
    const { at, right, missed } = round.state()
    assert.equal(at, 3)
    assert.equal(right, 1)
    assert.deepEqual(
      missed.map((one) => one.card.word.text),
      ["dos", "tres"]
    )
    assert.deepEqual(saved, ["dos 1"])
    // There is nothing more to keep.
    round.end()
    await quiet()
    assert.deepEqual(saved, ["dos 1"])
  })

  it("lets someone say that they were right", async () => {
    const { round, saved } = setup([
      question("uno", "build"),
      question("dos", "type"),
      question("uno", "type"),
      question("tres", "type"),
    ])
    // There is nothing to change before the answer, or when it was right.
    round.accept()
    assert.equal(round.state().verdict, null)
    round.answer({ right: false })
    round.next()
    round.answer({ right: false, note: "You wrote …" })
    round.accept()
    assert.deepEqual(round.state().verdict, { right: true })
    round.accept()
    round.next()
    // This word went wrong before, so it comes back all the same.
    round.answer({ right: false })
    round.accept()
    round.next()
    round.answer({ right: true })
    round.next()
    await quiet()
    const { right, missed } = round.state()
    assert.equal(right, 3)
    assert.deepEqual(
      missed.map(({ kind }) => kind),
      ["build"]
    )
    assert.deepEqual(saved, ["uno 0"])
  })

  it("leaves out what someone can't do where they are", async () => {
    const { round } = setup([
      question("uno", "say"),
      question("dos", "meaning"),
      question("tres", "say"),
    ])
    round.without(["say"])
    assert.deepEqual(
      round.state().questions.map((one) => one.card.word.text),
      ["dos"]
    )
    round.without(["meaning"])
    assert.equal(round.state().questions.length, 0)
  })

  it("keeps later what could not be kept at once", async () => {
    const { round, saved, pass, fail } = setup([question("uno", "type")], true)
    pass(1)
    round.answer({ right: false })
    round.next()
    await quiet()
    assert.deepEqual(saved, [])
    fail(false)
    round.end()
    await quiet()
    assert.deepEqual(saved, ["uno 1"])
  })
})

describe("a conversation", () => {
  const phrase = (text: string): Phrase => ({
    text,
    pieces: [[text]],
    reading: "",
  })
  const reply = (text: string, more: Partial<TalkReply> = {}): TalkReply => ({
    say: { ...phrase(text), translation: "…" },
    heard: null,
    judged: false,
    correction: null,
    ideas: [],
    reached: [],
    note: "",
    ...more,
  })

  function setup(answers: (TalkReply | Error | "wait")[]) {
    const asked: TalkTurn[][] = []
    const times: number[] = []
    const left: string[] = []
    let now = 0
    const conversation = createConversation({
      ask(turns, signal) {
        asked.push(turns)
        const next = answers.shift()!
        if (next === "wait")
          return new Promise((_, reject) =>
            signal.addEventListener("abort", () => {
              left.push(turns.at(-1)?.text ?? "")
              reject(new Error("left"))
            })
          )
        return next instanceof Error
          ? Promise.reject(next)
          : Promise.resolve(next)
      },
      addTime: async (minutes) => void times.push(minutes),
      now: () => now,
    })
    return {
      conversation,
      asked,
      times,
      left,
      pass: (minutes: number) => (now += minutes * MINUTE),
      lines: () =>
        conversation
          .state()
          .lines.map((line) =>
            line.who === "you"
              ? `you: ${line.text}${line.correction ? ` → ${line.correction.text}` : ""}`
              : `pika: ${line.say.text}`
          ),
    }
  }

  it("begins with Pika, and corrects the line that was answered", async () => {
    const { conversation, asked, lines } = setup([
      reply("¡Hola!"),
      reply("Muy bien.", {
        heard: phrase("quiero sopa"),
        judged: true,
        correction: { ...phrase("Quiero una sopa."), why: "…" },
      }),
      reply("Adiós."),
    ])
    conversation.begin()
    assert.equal(conversation.state().waiting, true)
    // It has begun already.
    conversation.begin()
    await quiet()
    assert.equal(conversation.send("  quiero sopa "), true)
    // One at a time.
    assert.equal(conversation.send("hola"), false)
    await quiet()
    assert.equal(conversation.send("   "), false)
    conversation.send("gracias")
    await quiet()
    assert.deepEqual(lines(), [
      "pika: ¡Hola!",
      "you: quiero sopa → Quiero una sopa.",
      "pika: Muy bien.",
      "you: gracias",
      "pika: Adiós.",
    ])
    assert.deepEqual(asked[0], [])
    assert.deepEqual(asked[1], [
      { who: "pika", text: "¡Hola!" },
      { who: "you", text: "quiero sopa" },
    ])
  })

  it("says what went wrong, and tries the same again", async () => {
    const { conversation, asked, lines } = setup([
      reply("¡Hola!"),
      new Error("Gemini has run out."),
      reply("Muy bien."),
    ])
    conversation.begin()
    await quiet()
    conversation.send("sopa")
    await quiet()
    assert.equal(conversation.state().trouble, "Gemini has run out.")
    assert.equal(conversation.state().waiting, false)
    conversation.retry()
    await quiet()
    assert.equal(conversation.state().trouble, "")
    assert.deepEqual(asked[2], asked[1])
    assert.deepEqual(lines(), ["pika: ¡Hola!", "you: sopa", "pika: Muy bien."])
  })

  it("gives back the last thing that was said, to say it better", async () => {
    const { conversation, asked, left, lines } = setup([
      reply("¡Hola!"),
      reply("¿Cómo?"),
      "wait",
      reply("Muy bien."),
    ])
    conversation.begin()
    await quiet()
    assert.equal(conversation.takeBack(), "")
    conversation.send("sopo")
    await quiet()
    assert.equal(conversation.takeBack(), "sopo")
    assert.deepEqual(lines(), ["pika: ¡Hola!"])
    // Also while Pika is still thinking about it.
    conversation.send("sope")
    assert.equal(conversation.takeBack(), "sope")
    await quiet()
    assert.deepEqual(left, ["sope"])
    assert.deepEqual(conversation.state(), {
      ...conversation.state(),
      waiting: false,
      trouble: "",
    })
    conversation.send("sopa")
    await quiet()
    assert.deepEqual(lines(), ["pika: ¡Hola!", "you: sopa", "pika: Muy bien."])
    assert.equal(asked.at(-1)!.length, 2)
  })

  it("keeps the time, also while someone thinks", async () => {
    const { conversation, times, left, pass } = setup([reply("¡Hola!"), "wait"])
    conversation.begin()
    await quiet()
    pass(1.5)
    conversation.send("sopa")
    pass(0.5)
    conversation.end()
    await quiet()
    assert.deepEqual(times, [2])
    assert.deepEqual(left, ["sopa"])
    assert.equal(conversation.state().waiting, false)
    conversation.end()
    assert.deepEqual(times, [2])
  })
})
