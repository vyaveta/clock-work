import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { fail, type Link } from "@/features/pika/lib/chain"
import { defaultSettings, type PikaSettings } from "@/features/pika/settings"
import { addFiles, addingNow, batches, dismissAdding } from "./client/adding"
import { forgetEmbedding, keepEmbedding } from "./client/embedding"
import { askOnce } from "./client/once"
import { createTalk, forEars, type TalkEnv } from "./client/talk"
import { UnreadableFile, type ReadDocument } from "./lib/document"
import type { Passage } from "./lib/passages"
import type { AnswerLine, EmbedProgress, LearningFile, Source } from "./types"

const settle = (ms = 0) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms))

const source = (n: number): Source => ({
  n,
  file: "lease",
  name: "Lease.pdf",
  page: n,
  guessed: false,
  heading: "",
  position: n,
  text: `Passage ${n}`,
})
const link = (name: string) =>
  ({ service: { id: "x", name } }) as unknown as Link

/** A conversation with stand-ins, and everything that was asked, said and turned on. */
function stage({
  settings = {},
  answers = [],
  hears = [],
  voices = ["Browser"],
}: {
  settings?: Partial<PikaSettings>
  /** One list of lines for each question. */
  answers?: (
    | AnswerLine[]
    | ((signal: AbortSignal) => AsyncGenerator<AnswerLine>)
  )[]
  hears?: string[]
  voices?: string[]
} = {}) {
  const asked: { question: string; aim: string | null; aloud: boolean }[] = []
  const said: string[] = []
  const happened: string[] = []
  let finish = () => {}
  const env: TalkEnv = {
    settings: { ...defaultSettings(), ...settings },
    links: (job) => (job === "speak" ? voices.map(link) : [link("Ears")]),
    ask(question, signal) {
      asked.push(question)
      const next = answers.shift() ?? []
      if (typeof next === "function") return next(signal)
      return (async function* () {
        for (const line of next) {
          await settle()
          yield line
        }
      })()
    },
    speak(text) {
      said.push(text)
      return { done: settle(), stop: () => happened.push("speech stopped") }
    },
    listen(_walk, { onPhase, onWords }) {
      const words = hears.shift()
      onPhase("listening")
      if (words) onWords(words.slice(0, 3))
      return {
        words:
          words === "WAIT"
            ? new Promise((resolve) => {
                finish = () => resolve("Finished early")
              })
            : settle().then(() => words ?? ""),
        finish: () => finish(),
        cancel: () => happened.push("listening stopped"),
      }
    },
    onFail: (job, { service }) =>
      happened.push(`${job} ${service.name} failed`),
    hush: () => {},
    unlock: () => {},
    alone: () => happened.push("alone"),
  }
  const talk = createTalk(env)
  return {
    talk,
    asked,
    said,
    happened,
    /** Until nothing goes on any more. */
    async quiet() {
      for (let i = 0; i < 25; i++) await settle()
    },
    lines: () =>
      talk
        .state()
        .lines.map(
          ({ who, text, note, writing, found }) =>
            `${note ? "note" : who}: ${text}${writing ? " (writing)" : ""}${found ? ` (${found})` : ""}`
        ),
  }
}

const answer = (text: string, by = "Gemini"): AnswerLine[] => [
  { kind: "start", by, from: "search", sources: [source(1), source(2)] },
  { kind: "text", text: text.slice(0, 5) },
  { kind: "text", text: text.slice(5) },
  { kind: "done", saved: true, text, sources: [source(2)] },
]

describe("talking about a file", () => {
  it("asks, writes the answer down and keeps quiet when it was typed", async () => {
    const { talk, asked, said, lines } = stage({
      answers: [answer("Two months [2].")],
    })
    const asking = talk.ask("How high is the deposit?")
    assert.deepEqual(lines(), [
      "you: How high is the deposit?",
      "pika:  (writing)",
    ])
    assert.equal(talk.state().phase, "thinking")
    await asking
    assert.deepEqual(lines(), [
      "you: How high is the deposit?",
      "pika: Two months [2].",
    ])
    const [, line] = talk.state().lines
    assert.equal(line.by, "Gemini")
    assert.deepEqual(
      line.sources?.map(({ n }) => n),
      [2]
    )
    assert.equal(talk.state().phase, "idle")
    assert.deepEqual(asked, [
      { question: "How high is the deposit?", aim: null, aloud: false },
    ])
    assert.deepEqual(said, [])
  })

  it("answers aloud when it was spoken to, and listens again when it asked something", async () => {
    const { talk, asked, said, quiet, lines } = stage({
      hears: ["Quiz me", "Two months"],
      answers: [answer("How high is the deposit [1]?"), answer("Right [2].")],
    })
    talk.toggleMic()
    await quiet()
    assert.deepEqual(asked, [
      { question: "Quiz me", aim: null, aloud: true },
      { question: "Two months", aim: null, aloud: true },
    ])
    assert.deepEqual(said, ["How high is the deposit?", "Right."])
    assert.equal(talk.state().phase, "idle")
    assert.equal(lines().length, 4)
  })

  it("follows how Pika is set to answer", async () => {
    const always = stage({
      settings: { replies: "always" },
      answers: [answer("Yes.")],
    })
    await always.talk.ask("Is it?")
    assert.deepEqual(always.said, ["Yes."])
    const never = stage({
      settings: { replies: "never" },
      hears: ["Is it?"],
      answers: [answer("Yes.")],
    })
    never.talk.toggleMic()
    await never.quiet()
    assert.equal(never.asked[0].aloud, false)
    assert.deepEqual(never.said, [])
  })

  it("starts the answer again when another service takes over", async () => {
    const { talk, lines } = stage({
      answers: [
        [
          { kind: "start", by: "Gemini", from: "search", sources: [] },
          { kind: "text", text: "Two" },
          { kind: "switched", note: "Gemini has run out for now." },
          ...answer("Three [1].", "Groq"),
        ],
      ],
    })
    await talk.ask("How many?")
    assert.deepEqual(lines(), [
      "you: How many?",
      "note: Gemini has run out for now.",
      "pika: Three [1].",
    ])
    assert.equal(talk.state().lines[2].by, "Groq")
  })

  it("shows what it found when there is no AI", async () => {
    const { talk, lines, said } = stage({
      settings: { replies: "always" },
      answers: [
        [
          { kind: "found", why: "none", sources: [source(1)] },
          { kind: "done", saved: true, text: "", sources: [source(1)] },
        ],
      ],
    })
    await talk.ask("How many?")
    assert.deepEqual(lines(), ["you: How many?", "pika:  (none)"])
    assert.deepEqual(said, [])
  })

  it("says what went wrong, and leaves no empty answer", async () => {
    const failed = stage({
      answers: [
        [{ kind: "failed", message: "Gemini did not accept the key." }],
      ],
    })
    await failed.talk.ask("How many?")
    assert.deepEqual(failed.lines(), [
      "you: How many?",
      "note: Gemini did not accept the key.",
    ])
    const lost = stage({ answers: [answer("Two months.").slice(0, 2)] })
    await lost.talk.ask("How many?")
    assert.deepEqual(lost.lines(), [
      "you: How many?",
      "pika: Two m",
      "note: The connection was lost before the answer was complete.",
    ])
    const refused = stage({
      answers: [
        async function* () {
          throw new Error("The database is waking up. Try again in a moment.")
        },
      ],
    })
    await refused.talk.ask("How many?")
    assert.deepEqual(refused.lines(), [
      "you: How many?",
      "note: The database is waking up. Try again in a moment.",
    ])
  })

  it("says when an answer couldn't be kept", async () => {
    const lines = answer("Two.")
    const { talk, lines: shown } = stage({
      answers: [
        [
          ...lines.slice(0, -1),
          { kind: "done", saved: false, text: "Two.", sources: [] },
        ],
      ],
    })
    await talk.ask("How many?")
    assert.match(shown()[2], /^note: This answer couldn't be kept/)
  })

  it("stops an answer when it is told to, or asked something else", async () => {
    let left = 0
    const slow = async function* (
      signal: AbortSignal
    ): AsyncGenerator<AnswerLine> {
      signal.addEventListener("abort", () => left++)
      yield { kind: "start", by: "Gemini", from: "all", sources: [] }
      yield { kind: "text", text: "It is " }
      await settle(1500)
      yield { kind: "text", text: "late" }
    }
    const { talk, lines, quiet } = stage({
      answers: [slow, slow, answer("Two.")],
    })
    void talk.ask("One?")
    await quiet()
    talk.stop()
    assert.equal(talk.state().phase, "idle")
    assert.deepEqual(lines(), ["you: One?", "pika: It is "])
    void talk.ask("Two?")
    await quiet()
    await talk.ask("Three?")
    await settle(1600)
    assert.equal(left, 2)
    assert.deepEqual(lines().slice(2), [
      "you: Two?",
      "pika: It is ",
      "you: Three?",
      "pika: Two.",
    ])
  })

  it("uses what was said when the button is pressed again", async () => {
    const { talk, asked, quiet } = stage({
      hears: ["WAIT"],
      answers: [answer("Yes.")],
    })
    talk.toggleMic()
    assert.equal(talk.state().phase, "listening")
    talk.toggleMic()
    await quiet()
    assert.equal(asked[0].question, "Finished early")
  })

  it("says when it heard nothing, but not after listening again by itself", async () => {
    const first = stage({ hears: [""] })
    first.talk.toggleMic()
    await first.quiet()
    assert.deepEqual(first.lines(), [
      "note: I didn't hear anything. Is the right microphone on?",
    ])
    const again = stage({
      settings: { handsFree: true },
      hears: ["Hello", ""],
      answers: [answer("Hi.")],
    })
    again.talk.toggleMic()
    await again.quiet()
    assert.deepEqual(again.lines(), ["you: Hello", "pika: Hi."])
  })

  it("reads an answer out, and stops at a second press", async () => {
    const { talk, said, happened } = stage({ answers: [answer("Two [1].")] })
    await talk.ask("How many?")
    const id = talk.state().lines[1].id
    void talk.readAloud(id)
    assert.equal(talk.state().reading, id)
    await talk.readAloud(id)
    assert.equal(talk.state().reading, null)
    assert.deepEqual(said, ["Two."])
    assert.ok(happened.includes("speech stopped"))
  })

  it("can be about something else on the way", async () => {
    const { talk, asked, said, lines } = stage({
      answers: [answer("Two months [2].")],
    })
    await talk.ask("How high is the deposit?")
    talk.turnTo({
      ask: async function* () {
        yield* answer("It is in login.ts:12.")
      },
      plain: (text) => text.replace(/ in login\.ts:\d+/, " there"),
    })
    await talk.ask("Where is the login?")
    assert.equal(asked.length, 1)
    assert.equal(lines().at(-1), "pika: It is in login.ts:12.")
    await talk.readAloud(talk.state().lines.at(-1)!.id)
    assert.deepEqual(said, ["It is there."])
  })

  it("puts what was said before above what is there", async () => {
    const { talk, lines } = stage({ answers: [answer("Two.")] })
    await talk.ask("New?")
    talk.load([
      { id: 1, who: "you", text: "Old?" },
      { id: 2, who: "pika", text: "", sources: [source(1)] },
      { id: 3, who: "you", text: "Older?" },
      { id: 4, who: "pika", text: "Yes.", by: "Groq" },
    ])
    assert.deepEqual(lines(), [
      "you: Old?",
      "pika:  (none)",
      "you: Older?",
      "pika: Yes.",
      "you: New?",
      "pika: Two.",
    ])
  })

  it("reads tables and page numbers as a person would", () => {
    assert.equal(
      forEars("Costs [1]:\n| Item | Price |\n|---|---:|\n| Rent [2] | 1,150 |"),
      "Costs:\nItem, Price.\n\nRent, 1,150."
    )
    assert.equal(
      forEars("It is on p. 3 [1], and on pp. 5-6. Stop. 7 are left."),
      "It is on page 3, and on pages 5-6. Stop. 7 are left."
    )
  })
})

const document = (pages: number, characters = 40): ReadDocument => ({
  kind: "pdf",
  pages: Array.from({ length: pages }, (_, index) => ({
    number: index + 1,
    blocks: [{ text: `Page ${index + 1}. `.padEnd(characters, "x") }],
  })),
  sections: [],
  guessed: false,
  empty: 0,
})

describe("adding files", () => {
  const limits = { files: 3, pages: 5, admin: false }
  const file = (name: string) => new File(["x"], name)

  function desk(read: (file: File) => ReadDocument | Promise<ReadDocument>) {
    const log: string[] = []
    return {
      log,
      env: {
        limits,
        used: 1,
        credentialId: null,
        read: async (
          file: File,
          { onPages }: { onPages: (pages: number) => void }
        ) => {
          const found = await read(file)
          onPages(found.pages.length)
          return found
        },
        start: async ({
          name,
          passages,
        }: {
          name: string
          passages: number
        }) => {
          log.push(`start ${name} ${passages}`)
          return { file: { id: name, name } as LearningFile }
        },
        send: async (id: string, passages: Passage[]) => {
          log.push(`send ${id} ${passages.length}`)
          return { file: { id, status: "ready" } as LearningFile }
        },
        remove: async (id: string) => void log.push(`remove ${id}`),
        onAdded: ({ id }: { id: string }, alone: boolean) =>
          void log.push(`added ${id}${alone ? " alone" : ""}`),
      },
    }
  }
  const failed = () =>
    addingNow().map(({ key, name, problem }) => {
      dismissAdding(key)
      return `${name}: ${problem}`
    })

  it("reads a file and sends its text", async () => {
    const { env, log } = desk(() => document(2))
    await addFiles([file("a.pdf")], env)
    assert.deepEqual(log, [
      "start a.pdf 2",
      "send a.pdf 2",
      "added a.pdf alone",
    ])
    assert.deepEqual(addingNow(), [])
  })

  it("keeps to the number of files and pages, and says why", async () => {
    const { env, log } = desk(({ name }) => document(name === "b.pdf" ? 6 : 1))
    await addFiles(["a.pdf", "b.pdf", "c.pdf", "d.pdf"].map(file), env)
    assert.deepEqual(log, ["start a.pdf 1", "send a.pdf 1", "added a.pdf"])
    assert.deepEqual(failed(), [
      "b.pdf: This file has 6 pages, and 5 is the most for one file. Split it, and add the part you need.",
      "c.pdf: You have 3 files, and 3 is the most you can keep. Remove one to add another.",
      "d.pdf: You have 3 files, and 3 is the most you can keep. Remove one to add another.",
    ])
  })

  it("counts a page with a book on it as many", async () => {
    const { env, log } = desk(() => document(1, 60_000))
    await addFiles([file("a.pdf")], env)
    assert.deepEqual(log, [])
    assert.match(failed()[0], /6 pages/)
  })

  it("says why a file can't be read, and goes on with the next", async () => {
    const { env, log } = desk(({ name }) => {
      if (name === "a.pdf") throw new UnreadableFile("This PDF is a scan.")
      return document(1)
    })
    await addFiles([file("a.pdf"), file("b.pdf")], env)
    assert.deepEqual(failed(), ["a.pdf: This PDF is a scan."])
    assert.equal(log.at(-1), "added b.pdf")
  })

  it("leaves nothing behind when sending fails or is stopped", async () => {
    const { env, log } = desk(() => document(1))
    await addFiles([file("a.pdf")], {
      ...env,
      send: async () => {
        throw new Error("Your database is full.")
      },
    })
    assert.deepEqual(failed(), ["a.pdf: Your database is full."])
    assert.equal(log.at(-1), "remove a.pdf")

    const adding = addFiles([file("b.pdf")], {
      ...env,
      send: async () => {
        dismissAdding(addingNow()[0].key)
        return { file: {} as LearningFile }
      },
    })
    await adding
    assert.deepEqual(addingNow(), [])
    assert.equal(log.at(-1), "remove b.pdf")
  })

  it("sends a long file in parts of a good size", () => {
    const passages = (count: number, length: number) =>
      Array.from({ length: count }, (_, position) => ({
        position,
        page: 1,
        heading: "",
        content: "x".repeat(length),
      }))
    assert.deepEqual(
      batches(passages(450, 100)).map(({ length }) => length),
      [200, 200, 50]
    )
    assert.deepEqual(
      batches(passages(250, 3000)).map(({ length }) => length),
      [133, 117]
    )
  })
})

describe("working out what a file is about", () => {
  const run = async (
    id: string,
    answers: (EmbedProgress | Error)[],
    again = false
  ) => {
    const waited: number[] = []
    let calls = 0
    await keepEmbedding(
      { id, embedded: 0, passages: 10 },
      async () => {
        calls++
        const next = answers.shift()
        if (!next || next instanceof Error) throw next ?? new Error("No more")
        return next
      },
      { again, wait: async (seconds) => void waited.push(seconds) }
    )
    return { waited, calls }
  }

  it("goes on until all of it is done, and waits when it is told to", async () => {
    assert.deepEqual(
      await run("a", [
        { embedded: 4, passages: 10 },
        { embedded: 6, passages: 10, wait: 30 },
        { embedded: 10, passages: 10 },
      ]),
      { waited: [30], calls: 3 }
    )
    // Done is done.
    assert.equal((await run("a", [])).calls, 0)
    forgetEmbedding("a")
  })

  it("tries again when the server can't be reached, but not forever", async () => {
    const down = new Error("Down")
    assert.deepEqual(await run("b", [down, { embedded: 10, passages: 10 }]), {
      waited: [5],
      calls: 2,
    })
    assert.deepEqual(await run("c", [down, down, down]), {
      waited: [5, 10],
      calls: 3,
    })
    assert.equal((await run("c", [])).calls, 0)
    assert.equal(
      (await run("c", [{ embedded: 10, passages: 10 }], true)).calls,
      1
    )
  })

  it("stops when no key can do it", async () => {
    assert.equal(
      (await run("d", [{ embedded: 0, passages: 10, needsKey: true }])).calls,
      1
    )
  })
})

describe("a question asked in passing", () => {
  const once = (lines: AnswerLine[], files: string[] = []) =>
    askOnce(
      { file: "lease", question: "How high?", aim: null },
      { signal: new AbortController().signal, files },
      async function* (question) {
        assert.equal(question.aloud, true)
        yield* lines
      }
    )

  it("gives the page of each thing in words, and nothing of it to the ears", async () => {
    const lines: AnswerLine[] = [
      { kind: "start", by: "Groq", from: "all", sources: [] },
      {
        kind: "done",
        saved: true,
        text: "Two months [1][2]. Paid at once [2], in [2019].",
        sources: [
          { ...source(1), page: 3 },
          { ...source(2), page: 3, guessed: true },
        ],
      },
    ]
    assert.deepEqual(await once(lines), {
      text: "Two months (p. 3, about p. 3). Paid at once (about p. 3), in [2019].",
      heard: "Two months. Paid at once, in [2019].",
      by: "Groq",
    })
    assert.match(
      (await once(lines, ["Lease.pdf", "Report.pdf"])).text,
      /^Two months \(Lease, p\. 3, Lease, about p\. 3\)/
    )
    // "Lease" could be either of these.
    assert.match(
      (await once(lines, ["Lease.pdf", "lease.docx"])).text,
      /^Two months \(Lease\.pdf, p\. 3, /
    )
  })

  it("gives the best passage when no AI can answer", async () => {
    const found = await once([
      { kind: "found", why: "resting", sources: [source(1), source(2)] },
      {
        kind: "done",
        saved: true,
        text: "",
        sources: [source(1), source(2)],
      },
    ])
    assert.equal(found.found?.why, "resting")
    assert.equal(found.found?.best?.source.n, 1)
    assert.ok(found.found?.best?.text)
  })

  it("says what went wrong", async () => {
    await assert.rejects(once([{ kind: "failed", message: "Full." }]), /Full\./)
    await assert.rejects(once([]), /connection was lost/)
  })
})

describe("a service that fails while it listens", () => {
  it("is told apart from hearing nothing", async () => {
    const { talk, lines, quiet } = stage()
    const env = createTalk({
      settings: defaultSettings(),
      links: () => [],
      ask: () => (async function* () {})(),
      speak: () => ({ done: settle(), stop: () => {} }),
      listen: () => ({
        words: Promise.reject(fail("blocked", "Allow the microphone.")),
        finish: () => {},
        cancel: () => {},
      }),
      onFail: () => {},
      hush: () => {},
      unlock: () => {},
      alone: () => {},
    })
    env.toggleMic()
    await quiet()
    assert.equal(env.state().lines[0].text, "Allow the microphone.")
    assert.deepEqual(lines(), [])
    talk.stop()
  })
})
