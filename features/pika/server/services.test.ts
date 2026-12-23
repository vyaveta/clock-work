import assert from "node:assert/strict"
import { test } from "node:test"
import { ServiceError } from "../lib/chain"
import { serviceFor } from "../services"
import { explainAi } from "./explain-ai"
import { call, readFailure } from "./failure"
import { heardText, TRANSCRIBERS } from "./listen"
import { openLive } from "./live"
import { SPEAKERS } from "./speak"
import { elevenLabsVoices, googleVoices, usualVoice } from "./voices"

/** No test here goes online: each answer is written down, in the shape the service's own documents give. */

type Sent = { url: string; init: RequestInit; body: Record<string, unknown> }

function answering(answer: () => Response) {
  const sent: Sent[] = []
  const fetcher = (async (url: string, init: RequestInit) => {
    sent.push({
      url,
      init,
      body: typeof init.body === "string" ? JSON.parse(init.body) : {},
    })
    return answer()
  }) as typeof fetch
  return { sent, fetcher }
}

const json = (value: unknown, status = 200, headers = {}) =>
  Response.json(value, { status, headers })

const header = (sent: Sent, name: string) =>
  new Headers(sent.init.headers).get(name)

const failureOf = async (run: () => Promise<unknown>) => {
  try {
    await run()
  } catch (error) {
    assert.ok(error instanceof ServiceError, String(error))
    return error.failure
  }
  assert.fail("It should have failed.")
}

const say = {
  key: "k-1",
  text: "Hello there",
  model: "m",
  voice: "v",
  speed: 1,
}
const wave = Uint8Array.from([82, 73, 70, 70])
const waveText = Buffer.from(wave).toString("base64")

test("Gemini's voice", async () => {
  const { sent, fetcher } = answering(() =>
    json({
      steps: [
        { type: "thought" },
        {
          type: "model_output",
          content: [
            { type: "text", text: "x" },
            { type: "audio", data: waveText },
          ],
        },
      ],
    })
  )
  const spoken = await SPEAKERS.gemini!({ ...say, voice: "Kore" }, fetcher)
  assert.deepEqual(spoken, { audio: wave, type: "audio/wav" })
  assert.equal(header(sent[0], "x-goog-api-key"), "k-1")
  assert.ok(!sent[0].url.includes("k-1"))
  assert.deepEqual(sent[0].body.generation_config, {
    speech_config: [{ voice: "Kore" }],
  })
  assert.equal(sent[0].body.store, false)

  const empty = answering(() => json({ steps: [] }))
  const failure = await failureOf(() => SPEAKERS.gemini!(say, empty.fetcher))
  assert.equal(failure.reason, "refused")
})

test("Groq's, Google's and ElevenLabs' voices", async () => {
  const sound = () => new Response(wave)
  const groq = answering(sound)
  await SPEAKERS.groq!({ ...say, voice: "troy", speed: 1.2 }, groq.fetcher)
  assert.equal(header(groq.sent[0], "authorization"), "Bearer k-1")
  assert.deepEqual(groq.sent[0].body, {
    model: "m",
    input: "Hello there",
    voice: "troy",
    response_format: "wav",
    speed: 1.2,
  })

  const google = answering(() => json({ audioContent: waveText }))
  const spoken = await SPEAKERS.google!(
    { ...say, voice: "hi-IN-Chirp3-HD-Aoede" },
    google.fetcher
  )
  assert.deepEqual(spoken, { audio: wave, type: "audio/mpeg" })
  assert.deepEqual(google.sent[0].body.voice, {
    name: "hi-IN-Chirp3-HD-Aoede",
    languageCode: "hi-IN",
  })

  const labs = answering(sound)
  await SPEAKERS.elevenlabs!({ ...say, voice: "a/b", speed: 1.5 }, labs.fetcher)
  assert.match(labs.sent[0].url, /text-to-speech\/a%2Fb\?/)
  assert.equal(header(labs.sent[0], "xi-api-key"), "k-1")
  assert.deepEqual(labs.sent[0].body, {
    text: "Hello there",
    model_id: "m",
    voice_settings: { speed: 1.2 },
  })
})

test("turning a recording into words", async () => {
  const request = { key: "k-1", audio: wave, model: "m", language: "en-GB" }
  const groq = answering(() => json({ text: " Open  credentials. " }))
  assert.equal(
    heardText(await TRANSCRIBERS.groq!(request, groq.fetcher)),
    "Open credentials."
  )
  const form = groq.sent[0].init.body as FormData
  assert.equal(form.get("language"), "en")
  assert.equal((form.get("file") as File).type, "audio/wav")

  const gemini = answering(() =>
    json({
      candidates: [
        {
          content: {
            parts: [{ text: "hm", thought: true }, { text: "Add a delay" }],
          },
        },
      ],
    })
  )
  assert.equal(
    await TRANSCRIBERS.gemini!(request, gemini.fetcher),
    "Add a delay"
  )
  assert.match(gemini.sent[0].url, /models\/m:generateContent$/)

  const labs = answering(() => json({ text: "Play music" }))
  assert.equal(
    await TRANSCRIBERS.elevenlabs!({ ...request, language: "" }, labs.fetcher),
    "Play music"
  )
  assert.equal((labs.sent[0].init.body as FormData).get("language_code"), null)
})

test("what Whisper makes up for silence is not taken as a request", () => {
  for (const imagined of [
    "Thank you for watching!",
    "Thanks for watching.",
    "[Music]",
    " you ",
    "Subtitles by the Amara.org community",
    "",
  ])
    assert.equal(heardText(imagined), "", imagined)
  assert.equal(heardText("Thank you"), "Thank you")
  assert.equal(heardText("Play music"), "Play music")
})

const NOW = new Date("2026-12-23T10:00:00Z")
const read = (status: number, body: unknown, headers = {}) =>
  readFailure("Service", status, new Headers(headers), body, NOW).failure

test("a refusal is understood, whichever service it comes from", () => {
  // Gemini: a bad key, the day's allowance, and too many in a minute. Its voices answer with a list.
  const google = (status: string, details: unknown[]) => ({
    error: { code: 0, message: "…", status, details },
  })
  const badKey = google("INVALID_ARGUMENT", [{ reason: "API_KEY_INVALID" }])
  assert.equal(read(400, badKey).reason, "key")
  assert.equal(read(400, [badKey]).reason, "key")
  const quota = (id: string) =>
    google("RESOURCE_EXHAUSTED", [
      { violations: [{ quotaId: id }] },
      { retryDelay: "34s" },
    ])
  const daily = read(
    429,
    quota("GenerateRequestsPerDayPerProjectPerModel-FreeTier")
  )
  assert.equal(daily.reason, "quota")
  assert.equal(daily.retryAt, "2026-12-24T08:00:00.000Z")
  const minute = read(
    429,
    quota("GenerateRequestsPerMinutePerProjectPerModel-FreeTier")
  )
  assert.equal(minute.reason, "busy")
  assert.equal(minute.retryAt, "2026-12-23T10:00:34.000Z")
  assert.equal(
    read(403, google("PERMISSION_DENIED", [{ reason: "SERVICE_DISABLED" }]))
      .reason,
    "setup"
  )
  assert.equal(
    read(403, google("PERMISSION_DENIED", [{ reason: "BILLING_DISABLED" }]))
      .reason,
    "setup"
  )

  // Groq.
  const groq = (message: string, code: string) => ({ error: { message, code } })
  assert.equal(
    read(401, groq("Invalid API Key", "invalid_api_key")).reason,
    "key"
  )
  assert.equal(
    read(
      400,
      groq("The model requires terms acceptance.", "model_terms_required")
    ).reason,
    "setup"
  )
  const spent = read(
    429,
    groq(
      "Rate limit reached for model on requests per day (RPD): Limit 100",
      "rate_limit_exceeded"
    ),
    { "retry-after": "7200" }
  )
  assert.equal(spent.reason, "quota")
  assert.equal(spent.retryAt, "2026-12-23T12:00:00.000Z")
  assert.equal(
    read(
      429,
      groq(
        "Rate limit reached on requests per minute (RPM)",
        "rate_limit_exceeded"
      ),
      { "retry-after": "12" }
    ).reason,
    "busy"
  )

  // ElevenLabs.
  const labs = (status: string) => ({ detail: { status, message: "…" } })
  assert.equal(read(401, labs("invalid_api_key")).reason, "key")
  assert.equal(read(401, labs("quota_exceeded")).reason, "quota")
  assert.equal(read(402, labs("insufficient_credits")).reason, "quota")
  assert.equal(read(401, labs("missing_permissions")).reason, "setup")
  assert.equal(read(404, labs("voice_not_found")).reason, "setup")
  assert.equal(read(429, labs("concurrent_limit_exceeded")).reason, "busy")

  assert.equal(read(503, null).reason, "busy")
  assert.equal(read(400, { error: "?" }).reason, "refused")
})

test("a service that can't be reached is passed over for a moment", async () => {
  const down = (async () => {
    throw new TypeError("fetch failed")
  }) as typeof fetch
  const failure = await failureOf(() =>
    call("Groq", "https://x.test", {}, down)
  )
  assert.deepEqual(failure, {
    reason: "busy",
    message: "Could not reach Groq.",
    retryAt: undefined,
  })
})

test("a live conversation gets a token that works once, never the key", async () => {
  const { sent, fetcher } = answering(() => json({ name: "auth_tokens/abc" }))
  const door = await openLive(
    {
      key: "k-1",
      model: "gemini-live-1",
      voice: "Kore",
      instructions: "You are Pika.",
      functions: [{ name: "go_back" }],
    },
    fetcher,
    NOW.getTime()
  )
  assert.deepEqual(door, {
    token: "auth_tokens/abc",
    model: "models/gemini-live-1",
  })
  const { uses, expireTime, newSessionExpireTime, bidiGenerateContentSetup } =
    sent[0].body as Record<string, unknown> & {
      bidiGenerateContentSetup: Record<string, unknown>
    }
  assert.equal(uses, 1)
  assert.equal(expireTime, "2026-12-23T10:30:00.000Z")
  assert.equal(newSessionExpireTime, "2026-12-23T10:02:00.000Z")
  assert.equal(bidiGenerateContentSetup.model, "models/gemini-live-1")
  assert.deepEqual(bidiGenerateContentSetup.tools, [
    { functionDeclarations: [{ name: "go_back" }] },
  ])
  assert.ok(!JSON.stringify(sent[0].body).includes("k-1"))
})

test("the voices of an account", async () => {
  const voice = (voice_id: string, name: string, category: string) => ({
    voice_id,
    name,
    category,
    labels: { accent: "british", descriptive: "laid_back" },
  })
  const labs = answering(() =>
    json({
      voices: [
        voice("3", "Library", "professional"),
        voice("2", "Roger - Laid-Back, Casual", "premade"),
        voice("1", "Mine", "generated"),
      ],
    })
  )
  const voices = await elevenLabsVoices("k", labs.fetcher)
  assert.deepEqual(
    voices.map((item) => item.id),
    ["1", "2", "3"]
  )
  assert.equal(voices[1].name, "Roger")
  assert.equal(voices[0].about, "Your own, laid back, british")
  assert.match(voices[2].about, /^Needs a paid plan/)

  const google = answering(() =>
    json({
      voices: [
        { name: "en-GB-Standard-A", ssmlGender: "FEMALE" },
        { name: "en-GB-Studio-B", ssmlGender: "MALE" },
        { name: "en-GB-Chirp3-HD-Puck", ssmlGender: "MALE" },
      ],
    })
  )
  assert.deepEqual(
    (await googleVoices("k", "en-GB", google.fetcher)).map((item) => item.id),
    ["en-GB-Chirp3-HD-Puck", "en-GB-Standard-A"]
  )
  const usual = (id: string, language: string) =>
    usualVoice(serviceFor("speak", id)!, "k", "c", language)
  assert.equal(await usual("google", "hi-IN"), "hi-IN-Chirp3-HD-Aoede")
  assert.equal(await usual("google", ""), "en-US-Chirp3-HD-Aoede")
  assert.equal(await usual("gemini", ""), "Kore")
})

test("an AI's answer that breaks off is no refusal", (t) => {
  t.mock.method(console, "error", () => {})
  const reason = (error: object) => explainAi("Gemini", error).failure.reason
  assert.equal(reason({ name: "AI_APICallError", statusCode: 200 }), "busy")
  assert.equal(reason({ name: "AI_APICallError", statusCode: 400 }), "refused")
  assert.equal(reason({ lastError: { statusCode: 429 } }), "busy")
  assert.equal(reason({ name: "TimeoutError" }), "busy")
})
