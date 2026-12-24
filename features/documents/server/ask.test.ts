import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"
import { setTimeout as wait } from "node:timers/promises"
import {
  withPostgres,
  type Database,
} from "@/features/databases/server/postgres"
import { startTestPostgres } from "@/features/databases/server/test-postgres"
import { fail, type Failure } from "@/features/pika/lib/chain"
import { defaultSettings } from "@/features/pika/settings"
import type { Passage } from "../lib/passages"
import { ROOM } from "../lib/prompt"
import type { LearningFile, Message } from "../types"
import {
  answerFrom,
  withoutThoughts,
  type Outcome,
  speakersOf,
  type Said,
  type Speaker,
} from "./answer"
import { turnsOf } from "./ask"
import * as library from "./library"
import { read, search, talkedAbout, type Search } from "./look"

const speaker = (provider: Speaker["provider"], name: string): Speaker => ({
  provider,
  name,
  credentialId: "key",
  model: "model",
})
const GEMINI = speaker("gemini", "Gemini")
const GROQ = speaker("groq", "Groq")

/** Everything that is said, and how it ends. `script`: what each service does, piece by piece. */
async function listen(
  script: Partial<
    Record<Speaker["provider"], (signal: AbortSignal) => AsyncGenerator<string>>
  >,
  {
    speakers = [GEMINI, GROQ],
    withinMs = 9000,
    firstWordMs = 80,
    leaveAfterMs = 0,
  } = {}
) {
  const left = new AbortController()
  if (leaveAfterMs) setTimeout(() => left.abort(), leaveAfterMs)
  const rested: string[] = []
  const said: Said[] = []
  const answers = answerFrom(
    speakers,
    ({ provider }, signal) => script[provider]!(signal),
    {
      left: left.signal,
      until: Date.now() + withinMs,
      firstWordMs,
      onFailure: ({ name }, failure: Failure) =>
        void rested.push(`${name}: ${failure.reason}`),
    }
  )
  for (;;) {
    const step = await answers.next()
    if (step.done) return { said, rested, outcome: step.value as Outcome }
    said.push(step.value)
  }
}

const words = (...pieces: string[]) =>
  async function* () {
    yield* pieces
  }
/** Like the AI library: nothing comes, and it stops when it is told to. */
const silence = async function* (signal: AbortSignal): AsyncGenerator<string> {
  await wait(10_000, null, { signal, ref: false })
  yield ""
}

describe("getting an answer", () => {
  it("passes the words on as they come", async () => {
    const { said, outcome, rested } = await listen({
      gemini: words("  Two ", "months", " [2]."),
    })
    assert.deepEqual(
      said.map((item) => (item.kind === "text" ? item.text : item.kind)),
      ["start", "Two ", "months", " [2]."]
    )
    assert.deepEqual(outcome, { by: GEMINI, text: "Two months [2]." })
    assert.deepEqual(rested, [])
  })

  it("goes to the next service when one fails, also halfway", async () => {
    const { said, outcome, rested } = await listen({
      gemini: async function* () {
        yield "Two"
        throw fail("quota", "Gemini's free allowance for today is used up.")
      },
      groq: words("Two months."),
    })
    assert.deepEqual(
      said.map(({ kind }) => kind),
      ["start", "text", "switched", "start", "text"]
    )
    assert.deepEqual(said[2], {
      kind: "switched",
      note: "Gemini has run out for now, so I switched to Groq.",
    })
    assert.deepEqual(outcome, { by: GROQ, text: "Two months." })
    assert.deepEqual(rested, ["Gemini: quota"])
  })

  it("doesn't wait forever for a first word", async () => {
    const { outcome, rested } = await listen({
      gemini: silence,
      groq: words("Here."),
    })
    assert.deepEqual(outcome, { by: GROQ, text: "Here." })
    assert.deepEqual(rested, ["Gemini: busy"])
  })

  it("counts an answer of nothing as none", async () => {
    const { outcome, rested } = await listen({
      gemini: words("<think>hm", "m</think>", "  "),
      groq: words(),
    })
    assert.equal(outcome.by, null)
    assert.deepEqual(rested, ["Gemini: refused", "Groq: refused"])
  })

  it("keeps what was said when the last one stops halfway, or time is up", async () => {
    const half = async function* () {
      yield "Two months, "
      throw fail("busy", "Gone")
    }
    assert.deepEqual(
      (await listen({ gemini: half }, { speakers: [GEMINI] })).outcome,
      { by: GEMINI, text: "Two months, …" }
    )
    const slow = async function* (signal: AbortSignal) {
      yield "It is "
      yield* silence(signal)
    }
    const { outcome, rested } = await listen({ gemini: slow }, { withinMs: 60 })
    assert.deepEqual(outcome, { by: GEMINI, text: "It is …" })
    assert.deepEqual(rested, [])
  })

  it("keeps what was said when the person leaves, and asks nobody else", async () => {
    const slow = async function* (signal: AbortSignal) {
      yield "It is "
      yield* silence(signal)
    }
    const early = await listen(
      { gemini: slow },
      { leaveAfterMs: 20, firstWordMs: 500 }
    )
    assert.deepEqual(early.outcome, { by: GEMINI, text: "It is …" })
    const none = await listen(
      { gemini: silence },
      { leaveAfterMs: 20, firstWordMs: 500 }
    )
    assert.deepEqual(none.outcome, { by: null, failures: [] })
    assert.deepEqual(none.rested, [])
  })

  it("leaves out what a model thinks to itself", () => {
    const clean = (...pieces: string[]) =>
      pieces.map(withoutThoughts()).join("|")
    assert.equal(
      clean("<thi", "nk>a <b> c</th", "ink>Yes, 1 <", " 2"),
      "||Yes, 1 |< 2"
    )
    assert.equal(clean("a<THINK>b</THINK>c"), "ac")
    assert.equal(clean("no tags"), "no tags")
  })
})

describe("who answers, and what they hear of the conversation", () => {
  const keys = [
    { id: "g", name: "", type: "GEMINI", hint: "" },
    { id: "q", name: "", type: "GROQ", hint: "" },
  ]
  const settings = {
    ...defaultSettings(),
    think: defaultSettings().think.map((slot) => ({
      ...slot,
      on: ["gemini", "groq", "openai"].includes(slot.service),
    })),
  }
  const resting = (service: "gemini" | "groq", reason: Failure["reason"]) => ({
    job: "think" as const,
    service,
    credentialId: service === "gemini" ? "g" : "q",
    restingUntil: new Date(Date.now() + 60_000).toISOString(),
    reason,
  })
  const names = (statuses: ReturnType<typeof resting>[]) => {
    const { speakers, why } = speakersOf({
      settings,
      keys,
      statuses,
      ready: true,
    })
    return [...speakers.map(({ name }) => name), why]
  }

  it("asks the services that are on, have a key and aren't resting", () => {
    assert.deepEqual(names([]), ["Gemini", "Groq", "resting"])
    assert.deepEqual(names([resting("gemini", "quota")]), ["Groq", "resting"])
    assert.deepEqual(
      names([resting("gemini", "busy"), resting("groq", "quota")]),
      ["Gemini", "resting"]
    )
    assert.deepEqual(
      names([resting("gemini", "key"), resting("groq", "quota")]),
      ["resting"]
    )
    assert.deepEqual(
      speakersOf({
        settings: defaultSettings(),
        keys,
        statuses: [],
        ready: true,
      }).why,
      "none"
    )
  })

  it("takes turns, starts with the person, and fits", () => {
    const say = (who: Message["who"], text: string): Message => ({
      id: 0,
      who,
      text,
    })
    assert.deepEqual(
      turnsOf(
        [
          say("pika", "Hello"),
          say("you", "How much?"),
          say("pika", "Two [3]."),
        ],
        1000
      ),
      [
        { role: "user", content: "How much?" },
        { role: "assistant", content: "Two." },
      ]
    )
    // The passages found without an AI have no words of their own.
    assert.deepEqual(
      turnsOf([say("you", "A?"), say("pika", ""), say("you", "B?")], 1000),
      [{ role: "user", content: "B?" }]
    )
    const long = turnsOf(
      [say("you", "Q1"), say("pika", "x".repeat(5000)), say("you", "Q2")],
      1000
    )
    assert.deepEqual(long, [{ role: "user", content: "Q2" }])
  })

  it("knows what was talked about", () => {
    const history: Message[] = [
      { id: 1, who: "you", text: "Who cleans the kitchen?" },
      { id: 2, who: "pika", text: "Nobody [1]." },
      { id: 3, who: "you", text: "How much is the deposit?" },
      { id: 4, who: "pika", text: "Two months [1]. Shall I explain the rent?" },
    ]
    assert.equal(
      talkedAbout(history),
      "How much is the deposit?\nShall I explain the rent?"
    )
    // "And why?" - "And who decided that?": both go back to the last question that says what it is about.
    assert.equal(
      talkedAbout([
        ...history,
        { id: 5, who: "you", text: "And why?" },
        { id: 6, who: "pika", text: "It is the rule [2]." },
      ]),
      "How much is the deposit?\nAnd why?"
    )
    assert.equal(talkedAbout([]), "")
  })
})

const postgres = await startTestPostgres()

describe(
  "finding what a question is about",
  { skip: postgres ? false : "No test database here" },
  () => {
    const FILLER =
      "The parties agree on the terms set out here, and confirm that they have read them with care. "
    /** Twelve pages, two passages each. Page 5 has the deposit, page 9 the pets. */
    const lease: Passage[] = Array.from({ length: 24 }, (_, position) => {
      const page = Math.floor(position / 2) + 1
      const heading =
        page < 5 ? "1 General" : page < 8 ? "2 Money" : "3 Living there"
      const about =
        position === 9
          ? "A deposit of two months is kept in an account. "
          : position === 17
            ? "Cats are welcome, dogs are not. "
            : ""
      return { position, page, heading, content: about + FILLER.repeat(12) }
    })
    const file = (
      id: string,
      more: Partial<LearningFile> = {}
    ): LearningFile => ({
      id,
      name: `${id}.pdf`,
      kind: "pdf",
      pages: 12,
      guessed: false,
      empty: 0,
      size: 1,
      characters: 1,
      passages: 24,
      embedded: 0,
      embedder: null,
      status: "ready",
      credentialId: "c",
      database: "d",
      sections: [
        { title: "1 General", page: 1, level: 1 },
        { title: "2 Money", page: 5, level: 1 },
        { title: "3 Living there", page: 8, level: 1 },
      ],
      addedAt: "",
      ...more,
    })

    const inside = <T>(work: (database: Database) => Promise<T>) =>
      withPostgres(postgres!.url, work, postgres!.options)
    before(() =>
      inside(async (database) => {
        await library.prepare(database)
        await library.keepPassages(database, "lease", lease)
        await library.keepPassages(database, "memo", [
          {
            position: 0,
            page: 1,
            heading: "Memo",
            content: "The deposit for the car was 500 euros.",
          },
        ])
        await library.keepPassages(
          database,
          "staff",
          Array.from({ length: 40 }, (_, position) => ({
            position,
            page: position + 1,
            heading: "",
            content: `${FILLER.repeat(4)}Department ${position} has a budget of ${4000 + position * 37} euros, and its door code is ${1000 + position * 13}. ${position === 12 ? "Robin waters the plants. " : ""}${FILLER.repeat(4)}`,
          }))
        )
        // Passage 3 "means" what the question of the test below means.
        await library.keepNumbers(
          database,
          "lease",
          lease.map(({ position }) => ({
            position,
            vector: position === 3 ? [1, 0] : [0, 1],
          }))
        )
      })
    )
    after(() => postgres!.stop())

    const look = (
      question: string,
      {
        files = [file("lease")],
        room = ROOM.gemini,
        ...more
      }: Partial<Pick<Search, "aim" | "history" | "files" | "embed">> & {
        room?: { whole: number; part: number }
      } = {}
    ) =>
      inside(async (database) => {
        const databases = [{ database, files: files.map(({ id }) => id) }]
        const { choice } = await search({
          question,
          aim: null,
          history: [],
          files,
          databases,
          embed: async () => null,
          ...more,
        })
        const { spots, from } = choice(room)
        const passages = await read(databases, files, spots)
        assert.equal(passages.length, spots.length)
        return {
          from,
          places: spots.map(({ file, position }) => `${file} ${position}`),
          texts: passages.map(({ text }) => text),
        }
      })

    it("gives the passages with the answer, and what stands beside them", async () => {
      const { from, places, texts } = await look("How high is the deposit?")
      assert.equal(from, "search")
      assert.deepEqual(places, ["lease 8", "lease 9", "lease 10"])
      assert.match(texts[1], /two months/)
    })

    it("uses what was talked about for a question like “and why?”", async () => {
      const { places } = await look("And why?", {
        history: [{ id: 1, who: "you", text: "Are dogs allowed?" }],
      })
      assert.ok(places.includes("lease 17"), places.join())
    })

    it("goes on from the last question, in a file where much sounds the same", async () => {
      const files = [file("staff", { sections: [], pages: 40, passages: 40 })]
      const history: Message[] = [
        { id: 1, who: "you", text: "What budget does department 27 have?" },
        { id: 2, who: "pika", text: "4999 euros [1]." },
      ]
      for (const question of [
        "What budget does department 27 have?",
        "and its door code?",
        "What is the door code?",
      ]) {
        const { places } = await look(question, { files, history })
        assert.ok(places.includes("staff 27"), `${question} ${places.join()}`)
      }
      // Something else entirely: what was asked before doesn't get in the way.
      const { from, places } = await look("Who waters the plants?", {
        files,
        history,
      })
      assert.deepEqual(
        [from, ...places.slice(0, 2)],
        ["search", "staff 11", "staff 12"]
      )
    })

    it("finds by meaning when no word is the same", async () => {
      const files = [file("lease", { embedded: 24, embedder: "gemini" })]
      const asked: string[] = []
      const { places } = await look("Welche Regeln gelten?", {
        files,
        embed: async (mark, text) => {
          asked.push(`${mark}: ${text}`)
          return [1, 0]
        },
      })
      assert.deepEqual(asked, ["gemini: Welche Regeln gelten?"])
      assert.ok(places.includes("lease 3"), places.join())
    })

    it("reads the page or the part that was named", async () => {
      assert.deepEqual((await look("What does page 9 say?")).places, [
        "lease 16",
        "lease 17",
      ])
      const { places } = await look("Explain chapter 2")
      assert.deepEqual(
        places,
        [8, 9, 10, 11, 12, 13].map((position) => `lease ${position}`)
      )
      // Something in that chapter: the best of it comes first, and the rest of the file isn't lost.
      const { places: best } = await look("What about dogs in chapter 3?", {
        room: { whole: 9000, part: 3000 },
      })
      assert.deepEqual(best, ["lease 17", "lease 18"])
    })

    it("takes passages from all over the file for a question about all of it", async () => {
      const all = await look("Explain it to me", { room: ROOM.gemini })
      assert.equal(all.from, "all")
      assert.equal(all.places.length, 24)
      const some = await look("Explain it simply", {
        aim: "explain",
        room: ROOM.groq,
      })
      assert.equal(some.from, "spread")
      assert.equal(some.places[0], "lease 0")
      assert.equal(some.places.at(-1), "lease 23")
      assert.ok(some.places.length > 8 && some.places.length < 13)
    })

    it("shows an AI something when nothing fits, so it can say so", async () => {
      const { from, places } = await look("What about zebras?")
      assert.equal(from, "spread")
      assert.ok(places.length > 8)
    })

    it("sends a short file whole", async () => {
      const { from, places } = await look("What about zebras?", {
        files: [file("memo", { pages: 1 })],
      })
      assert.deepEqual([from, ...places], ["all", "memo 0"])
    })

    it("searches several files, and prefers the one that is named", async () => {
      const files = [file("lease"), file("memo", { sections: [] })]
      const { places } = await look("How high is the deposit?", { files })
      assert.ok(places.includes("memo 0") && places.includes("lease 9"))
      const { places: named } = await look("the deposit in the memo", {
        files,
        room: { whole: 9000, part: 100 },
      })
      assert.deepEqual(named, ["memo 0"])
    })
  }
)
