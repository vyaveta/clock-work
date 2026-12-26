import assert from "node:assert/strict"
import { test } from "node:test"
import {
  chainFor,
  fail,
  nextPacificDay,
  nextPacificMonth,
  pacificMonth,
  restFor,
  switchedText,
  whenBack,
  type SavedKey,
  type Status,
} from "./lib/chain"
import {
  fromBase64,
  fromPcm16,
  Listener,
  loudness,
  Resampler,
  toBase64,
  toPcm16,
  toWav,
} from "./lib/pcm"
import { chatPrompt, liveFunctions, readThought } from "./lib/prompt"
import { partsFor, pieces, sentences, spoken } from "./lib/speech"
import { SERVICES, serviceFor } from "./services"
import {
  defaultSettings,
  modeOf,
  move,
  readSettings,
  type Slot,
} from "./settings"

const slot = (
  service: Slot["service"],
  on = true,
  credentialId: string | null = null
): Slot => ({ service, on, credentialId, model: null, voice: null })

const key = (id: string, type: string): SavedKey => ({
  id,
  name: id,
  type,
  hint: "",
})

test("everyone starts with what works without a key", () => {
  const settings = defaultSettings()
  assert.equal(modeOf(settings), "basic")
  for (const job of ["listen", "speak"] as const) {
    const chain = chainFor(job, settings[job], { keys: [], statuses: [] })
    assert.deepEqual(
      chain.map((link) => link.service.id),
      ["browser"]
    )
    assert.equal(chain[0].problem, null)
  }
  assert.deepEqual(
    chainFor("think", settings.think, { keys: [], statuses: [] }),
    []
  )
})

test("services are tried in the person's order, passing over what can't work now", () => {
  const now = new Date("2026-12-23T10:00:00Z")
  const later = "2026-12-23T12:00:00Z"
  const resting = (
    service: Status["service"],
    credentialId: string | null,
    until = later
  ): Status => ({
    job: "speak",
    service,
    credentialId,
    restingUntil: until,
    reason: "quota",
  })
  const read = (slots: Slot[], keys: SavedKey[], statuses: Status[]) =>
    chainFor("speak", slots, { keys, statuses, now }).map(
      ({ service, key, problem }) =>
        `${service.id}${key ? `:${key.id}` : ""}${problem ? ` ${problem.kind}` : ""}`
    )

  const slots = [
    slot("elevenlabs"),
    slot("gemini", true, "old"),
    slot("groq", false),
    slot("google"),
    slot("browser"),
  ]
  const keys = [
    key("new", "GEMINI"),
    key("old", "GEMINI"),
    key("labs", "ELEVENLABS"),
    key("fast", "GROQ"),
  ]
  assert.deepEqual(read(slots, keys, [resting("elevenlabs", "labs")]), [
    "elevenlabs:labs resting",
    "gemini:old",
    "google no key",
    "browser",
  ])
  // A rest belongs to one key and one job, and ends.
  assert.deepEqual(
    read(slots.slice(0, 1), keys, [resting("elevenlabs", "another")]),
    ["elevenlabs:labs"]
  )
  assert.deepEqual(
    read(slots.slice(0, 1), keys, [
      resting("elevenlabs", "labs", "2026-12-23T09:59:00Z"),
    ]),
    ["elevenlabs:labs"]
  )
  // A key that was deleted gives way to another for the same service.
  assert.deepEqual(read([slot("gemini", true, "gone")], keys, []), [
    "gemini:new",
  ])
})

test("how long a service rests", () => {
  const now = new Date("2026-12-23T10:00:00Z")
  const minutes = (until: Date | null) =>
    until && (until.getTime() - now.getTime()) / 60_000
  assert.equal(minutes(restFor(fail("busy", "").failure, now)), 1)
  assert.equal(minutes(restFor(fail("quota", "").failure, now)), 60)
  assert.equal(minutes(restFor(fail("key", "").failure, now)), 24 * 60)
  assert.equal(restFor(fail("refused", "").failure, now), null)
  assert.equal(restFor(fail("unsupported", "").failure, now), null)
  // What the service said counts more, unless it is already past.
  const until = new Date("2026-12-23T10:20:00Z")
  assert.equal(minutes(restFor(fail("quota", "", until).failure, now)), 20)
  const past = new Date("2026-12-23T09:00:00Z")
  assert.equal(minutes(restFor(fail("busy", "", past).failure, now)), 1)
})

test("days and months end at midnight in California", () => {
  const day = (now: string) => nextPacificDay(new Date(now)).toISOString()
  assert.equal(day("2026-12-23T10:00:00Z"), "2026-12-24T08:00:00.000Z")
  assert.equal(day("2026-12-23T07:59:00Z"), "2026-12-23T08:00:00.000Z")
  assert.equal(day("2026-07-01T12:00:00Z"), "2026-07-02T07:00:00.000Z")
  // The days the clocks change: 23 and 25 hours long.
  assert.equal(day("2026-03-08T09:00:00Z"), "2026-03-09T07:00:00.000Z")
  assert.equal(day("2026-11-01T08:00:00Z"), "2026-11-02T08:00:00.000Z")

  assert.equal(pacificMonth(new Date("2027-01-01T07:59:00Z")), "2026-12")
  assert.equal(pacificMonth(new Date("2027-01-01T08:00:00Z")), "2027-01")
  const month = (now: string) => nextPacificMonth(new Date(now)).toISOString()
  assert.equal(month("2026-12-23T10:00:00Z"), "2027-01-01T08:00:00.000Z")
  assert.equal(month("2026-03-02T10:00:00Z"), "2026-04-01T07:00:00.000Z")
})

test("a switch is said in plain words", () => {
  assert.equal(
    switchedText("Gemini", "quota", "Groq"),
    "Gemini has run out for now, so I switched to Groq."
  )
  const now = new Date(2026, 11, 23, 10, 0)
  assert.equal(whenBack(new Date(2026, 11, 23, 10, 0, 30), now), "in a minute")
  assert.equal(whenBack(new Date(2026, 11, 23, 10, 12), now), "in 12 minutes")
  assert.match(whenBack(new Date(2026, 11, 23, 13, 30), now), /^at .*30/)
  assert.match(whenBack(new Date(2026, 11, 24, 8, 0), now), /^tomorrow at /)
  assert.match(whenBack(new Date(2027, 0, 1, 8, 0), now), /^on /)
})

test("saved settings are read forgivingly", () => {
  assert.deepEqual(readSettings(null), defaultSettings())
  assert.deepEqual(readSettings("nonsense"), defaultSettings())
  assert.deepEqual(
    readSettings(JSON.parse(JSON.stringify(defaultSettings()))),
    defaultSettings()
  )

  const read = readSettings({
    speak: [
      { service: "groq", on: true, voice: "troy", model: 5, credentialId: "" },
      { service: "groq", on: false },
      { service: "vapi", on: true },
      { service: "browser" },
      null,
    ],
    listen: "none",
    live: { service: "gemini", on: true, voice: "Puck" },
    replies: "sometimes",
    handsFree: true,
    language: "en-US; drop table",
    speed: 9,
  })
  assert.deepEqual(read.speak[0], {
    service: "groq",
    on: true,
    credentialId: null,
    model: null,
    voice: "troy",
  })
  // Every service is in the list once, the ones that weren't saved turned off at the end.
  assert.deepEqual(
    read.speak.map((item) => item.service).sort(),
    SERVICES.speak.map((service) => service.id).sort()
  )
  assert.deepEqual(
    read.speak.filter((item) => item.on).map((item) => item.service),
    ["groq"]
  )
  assert.deepEqual(read.listen, defaultSettings().listen)
  assert.equal(modeOf(read), "live")
  assert.equal(read.live.voice, "Puck")
  assert.equal(read.replies, "voice")
  assert.equal(read.language, "")
  assert.equal(read.speed, 1.5)
})

test("moving a service in its list", () => {
  const list = [slot("browser"), slot("kokoro"), slot("gemini")]
  const order = (slots: Slot[]) => slots.map((item) => item.service).join(" ")
  assert.equal(order(move(list, 2, 0)), "gemini browser kokoro")
  assert.equal(order(move(list, 0, 1)), "kokoro browser gemini")
  assert.equal(move(list, 0, -1), list)
  assert.equal(move(list, 2, 3), list)
})

test("every service that speaks says how much it takes at once", () => {
  for (const service of SERVICES.speak) assert.ok(service.limit, service.id)
  assert.equal(serviceFor("speak", "groq")?.limit, 200)
  assert.equal(serviceFor("speak", "openai"), undefined)
})

test("a reply is said without its formatting", () => {
  assert.equal(
    spoken("**Done!** I added [Gmail](https://x.y/z) and `Delay` 🎉"),
    "Done! I added Gmail and Delay"
  )
  assert.equal(
    spoken(
      "## The rent\nIt is 1,150 euros.\n\n**Deposit**\n\nTwo months' rent\n### Why?\nTo be safe."
    ),
    "The rent. It is 1,150 euros. Deposit. Two months' rent Why? To be safe."
  )
  assert.equal(
    spoken("You can:\n- open pages\n- add steps.\n1. run them"),
    "You can: open pages. add steps. run them."
  )
  assert.equal(
    spoken("See https://www.example.com/a/b?c=1 for more"),
    "See example.com for more"
  )
  assert.equal(
    spoken("Schedule → Job search → Gmail"),
    "Schedule, then Job search, then Gmail"
  )
  assert.equal(
    spoken("Use snake_case_names and 2 * 3 * 4"),
    "Use snake_case_names and 2 * 3 * 4"
  )
})

test("a long reply is cut where a reader would pause", () => {
  const text =
    "I added a delay. Then I connected it to Gmail, which was already there. Shall I save it now?"
  for (const limit of [20, 40, 60, 200]) {
    const parts = pieces(text, limit)
    assert.ok(
      parts.every((part) => part.length <= limit),
      String(limit)
    )
    assert.equal(parts.join(" "), text)
  }
  assert.deepEqual(pieces(text, 60), [
    "I added a delay.",
    "Then I connected it to Gmail, which was already there.",
    "Shall I save it now?",
  ])
  assert.deepEqual(pieces("abcdefghij", 4), ["abcd", "efgh", "ij"])
  assert.deepEqual(
    sentences(
      "It grew by 1.5 percent in total. See p. 3 for more, e.g. the table there. Dr. Miller wrote it in May!"
    ),
    [
      "It grew by 1.5 percent in total.",
      "See p. 3 for more, e.g. the table there.",
      "Dr. Miller wrote it in May!",
    ]
  )
  const rent = "家賃は毎月一日に口座へ振り込んでいただくことになっています。"
  assert.deepEqual(sentences(rent + rent), [rent, rent])
  assert.deepEqual(sentences("Done. Anything else? I can also run it."), [
    "Done. Anything else? I can also run it.",
  ])
  assert.deepEqual(
    partsFor("Opening your credentials now. There are three of them. —", {
      limit: 200,
      bySentence: true,
    }),
    ["Opening your credentials now.", "There are three of them."]
  )
  assert.deepEqual(partsFor(text, { limit: 1200 }), [text])
})

test("sound is slowed to what the services take, however it arrives", () => {
  const seconds = 0.5
  const rate = 48_000
  const tone = Float32Array.from(
    { length: rate * seconds },
    (_, index) => Math.sin((2 * Math.PI * 440 * index) / rate) * 0.5
  )
  const whole = new Resampler(rate).push(tone)
  assert.ok(Math.abs(whole.length - 16_000 * seconds) <= 1)
  assert.ok(Math.abs(loudness(whole) - loudness(tone)) < 0.01)

  for (const from of [44_100, 48_000]) {
    const resampler = new Resampler(from)
    let made = 0
    for (let at = 0; at < from; at += 128)
      made += resampler.push(new Float32Array(Math.min(128, from - at))).length
    assert.ok(Math.abs(made - 16_000) <= 1, `${from}: ${made}`)
  }
  const same = new Float32Array(10)
  assert.equal(new Resampler(16_000).push(same), same)
})

test("a recording becomes a WAV file, and samples survive the way there and back", () => {
  const samples = Float32Array.from([0, 0.5, -0.5, 1, -1, 2, -2])
  const pcm = toPcm16(samples)
  assert.deepEqual([...pcm], [0, 16383, -16384, 32767, -32768, 32767, -32768])
  const back = fromPcm16(new Uint8Array(pcm.buffer))
  assert.ok(Math.abs(back[1] - 0.5) < 0.001 && Math.abs(back[2] + 0.5) < 0.001)

  const wav = toWav([pcm, pcm], 16_000)
  const view = new DataView(wav.buffer)
  const text = (at: number) => String.fromCharCode(...wav.subarray(at, at + 4))
  assert.equal(wav.length, 44 + 28)
  assert.deepEqual(
    [text(0), text(8), text(12), text(36)],
    ["RIFF", "WAVE", "fmt ", "data"]
  )
  assert.equal(view.getUint32(4, true), wav.length - 8)
  assert.equal(view.getUint16(22, true), 1)
  assert.equal(view.getUint32(24, true), 16_000)
  assert.equal(view.getUint32(28, true), 32_000)
  assert.equal(view.getUint32(40, true), 28)
  assert.equal(view.getInt16(44 + 2, true), 16383)

  const bytes = Uint8Array.from({ length: 70_000 }, (_, index) => index % 256)
  assert.equal(toBase64(bytes), Buffer.from(bytes).toString("base64"))
  assert.deepEqual(fromBase64(toBase64(bytes)), bytes)
})

test("a recording ends by itself when the person stops talking", () => {
  const run = (levels: [level: number, ms: number][]) => {
    const listener = new Listener()
    let at = 0
    for (const [level, ms] of levels)
      for (let passed = 0; passed < ms; passed += 20) {
        at += 20
        const state = listener.hear(level, 20)
        if (state === "done" || state === "nothing") return `${state} ${at}`
      }
    return listener.state
  }
  // Quiet, a sentence with a short pause in it, then nothing more.
  assert.equal(
    run([
      [0.004, 600],
      [0.09, 900],
      [0.004, 500],
      [0.08, 700],
      [0.004, 3000],
    ]),
    `done ${600 + 900 + 500 + 700 + 1100}`
  )
  assert.equal(run([[0.004, 20_000]]), "nothing 8000")
  // A click is no speech.
  assert.equal(
    run([
      [0.004, 500],
      [0.3, 60],
      [0.004, 8000],
    ]),
    "nothing 8000"
  )
  // A noisy room: speech still stands out from it.
  assert.equal(
    run([
      [0.03, 3000],
      [0.2, 800],
      [0.03, 3000],
    ]),
    "done 4900"
  )
  // Someone who talks at once.
  assert.equal(
    run([
      [0.08, 1000],
      [0.004, 2000],
    ]),
    "done 2100"
  )
  // Someone who never pauses is stopped after a while.
  const words = Array.from({ length: 200 }, () => [
    [0.1, 260],
    [0.05, 60],
  ]).flat() as [number, number][]
  assert.equal(run(words), "done 45000")
  // A loud fan is no speech, neither on its own nor after what was said.
  assert.equal(run([[0.12, 20_000]]), "nothing 8000")
  assert.equal(
    run([
      [0.12, 3000],
      [0.3, 900],
      [0.12, 20_000],
    ]),
    `done ${3000 + 900 + 2000 + 1100}`
  )
})

const VIEW = {
  path: "/workflows/abc",
  screen: "",
  admin: false,
  now: "Wednesday 23 December 2026, 14:05 (Asia/Kolkata)",
  workflow: { name: 'My "daily" jobs', steps: ["Schedule", "Gmail"] },
  workflows: ["Invoices"],
  plans: [],
  languages: [],
  files: [],
  file: null,
}

test("an AI is told what it can do, and only that", () => {
  const prompt = chatPrompt(VIEW)
  assert.match(prompt, /- add_steps \{ steps: \[\{ node: NODE/)
  assert.match(
    prompt,
    /The workflow "My \\"daily\\" jobs" is open\. Its steps: "Schedule", "Gmail"\./
  )
  // The admin panel is only for admins, and so is knowing of it.
  assert.ok(!prompt.includes("/admin"))
  assert.match(
    chatPrompt({ ...VIEW, admin: true }),
    /\/admin\/announcements \(What's new: send a notification to all users/
  )
  assert.doesNotMatch(JSON.stringify(liveFunctions(false)), /\/admin/)
  assert.match(JSON.stringify(liveFunctions(true)), /\/admin\/feedback/)
  // It knows that it can use pages, and what is on the one that is open.
  assert.match(prompt, /never say that you can't click/)
  assert.doesNotMatch(prompt, /On the screen now/)
  assert.match(
    chatPrompt({ ...VIEW, screen: 'Buttons: "Send".' }),
    /On the screen now:\nButtons: "Send"\.$/
  )
  assert.match(
    chatPrompt({ ...VIEW, languages: ["Mandarin Chinese"] }),
    /Languages they learn: "Mandarin Chinese"\./
  )
  assert.match(prompt, /Files they gave you to read: none\.\n?/)
  assert.match(
    chatPrompt({
      ...VIEW,
      files: ["Lease.pdf", "Notes.docx"],
      file: "Lease.pdf",
    }),
    /read: "Lease\.pdf", "Notes\.docx"\. They are looking at "Lease\.pdf"/
  )
  assert.ok(prompt.length < 11_850, String(prompt.length))

  const functions = liveFunctions(false)
  const names = functions.map((item) => item.name)
  assert.ok(names.includes("confirm") && names.includes("end_conversation"))
  assert.equal(new Set(names).size, names.length)
  // Gemini refuses a whole conversation over one field it doesn't know.
  const allowed = new Set([
    "type",
    "description",
    "enum",
    "items",
    "properties",
    "required",
  ])
  const check = (schema: Record<string, unknown>) => {
    for (const [field, value] of Object.entries(schema)) {
      assert.ok(allowed.has(field), field)
      if (field === "type")
        assert.match(
          String(value),
          /^(OBJECT|STRING|NUMBER|INTEGER|BOOLEAN|ARRAY)$/
        )
      if (field === "items") check(value as Record<string, unknown>)
      if (field === "properties")
        for (const inner of Object.values(value as object)) check(inner)
    }
  }
  for (const { parameters } of functions)
    if (parameters) check(parameters as Record<string, unknown>)
})

test("only what Pika can do is taken from an AI's answer", () => {
  assert.deepEqual(
    readThought(
      {
        say: " Opening it. ",
        steps: [
          { do: "open_page", with: { page: "/credentials", extra: 1 } },
          { do: "go_back" },
          { do: "fill_in", with: { field: "Push", text: true } },
        ],
      },
      ""
    ),
    {
      say: "Opening it.",
      steps: [
        { do: "open_page", with: { page: "/credentials" } },
        { do: "go_back", with: {} },
        { do: "fill_in", with: { field: "Push", text: "on" } },
      ],
    }
  )
  // At the first thing it made up it stops, and hears why.
  const upTo = (step: unknown) =>
    readThought(
      { say: "", steps: [{ do: "go_back" }, step, { do: "help" }] },
      ""
    )
  for (const [step, wrong] of [
    [
      { do: "open_page", with: { page: "https://evil.example" } },
      /^open_page: that isn't how it is used\. Give it \{ page: PAGE \}\.$/,
    ],
    [
      { do: "delete_workflow", with: { name: "Invoices" } },
      /^"delete_workflow" is not a command\.$/,
    ],
    [{ do: "constructor", with: {} }, /not a command/],
    [null, /not a command/],
  ] as const) {
    const thought = upTo(step)
    assert.deepEqual(thought?.steps, [{ do: "go_back", with: {} }])
    assert.match(thought?.wrong ?? "", wrong)
  }
  const many = readThought(
    { say: "", steps: Array.from({ length: 20 }, () => ({ do: "go_back" })) },
    ""
  )
  assert.equal(many?.steps.length, 12)
  assert.match(many?.wrong ?? "", /first 12 steps/)
  assert.deepEqual(readThought(undefined, "Just words."), {
    say: "Just words.",
    steps: [],
  })
  assert.equal(readThought(undefined, '{"say": "cut of'), null)
  assert.equal(readThought({ say: "", steps: [] }, ""), null)
})
