import assert from "node:assert/strict"
import { beforeEach, test } from "node:test"
import { fail, type Link } from "./lib/chain"
import type { Step } from "./lib/commands"
import type { Chosen } from "./lib/finds"
import type { Thought } from "./lib/prompt"
import {
  choose,
  clearPika,
  connect,
  giveWay,
  pikaState,
  send,
  startListening,
  stopPika,
  toggleMic,
  type Env,
} from "./client/session"
import type { Asked, Outcome } from "./client/runner"
import { serviceFor, type Job } from "./services"
import { defaultSettings } from "./settings"

/** Whole conversations, with stand-ins for the microphone, the voices, the AIs and the app. */

const link = (job: Job, id: string): Link => ({
  slot: {
    service: id as never,
    on: true,
    credentialId: null,
    model: null,
    voice: null,
  },
  service: serviceFor(job, id)!,
  key: null,
  problem: null,
})

type LiveWatch = Parameters<Env["talkLive"]>[2]

let done: Step[]
let spoken: string[]
let missed: string[]
let failures: string[]
let hushed: boolean
/** What the microphone will hear, one after another. An error is a microphone that doesn't work. */
let toHear: (string | Error)[]
let outcomes: Partial<Record<Step["do"], Outcome>>
/** How the last step was asked for. */
let asked: Asked | undefined
let live: { watch: LiveWatch; typed: string[]; ended: boolean } | null
let env: Env

function set(
  patch: Partial<Env> & { services?: Partial<Record<Job, string[]>> } = {}
) {
  const { services, ...rest } = patch
  env = {
    owner: "someone",
    settings: defaultSettings(),
    links: (job) =>
      (
        services?.[job] ??
        (job === "listen" || job === "speak" ? ["browser"] : [])
      ).map((id) => link(job, id)),
    back: () => null,
    scene: () => ({
      path: "/workflows",
      canvas: null,
      isAdmin: false,
      today: "2026-12-23",
    }),
    see: async () => {},
    loaded: async () => false,
    view: async () => ({
      path: "/workflows",
      now: "now",
      workflow: null,
      workflows: [],
      plans: [],
      languages: [],
      files: [],
      file: null,
      screen: "",
      admin: false,
    }),
    screen: () => 'The page is "Workflows".',
    run: async (step, how) => {
      done.push(step)
      asked = how
      return outcomes[step.do] ?? { say: `Did ${step.do}.` }
    },
    onFail: (job, { service }, { reason }) =>
      failures.push(`${job} ${service.id} ${reason}`),
    onBack: (job, { service }) => failures.push(`${job} ${service.id} is back`),
    hush: (on) => {
      hushed = on
    },
    unlock: () => {},
    speak: (text) => {
      spoken.push(text)
      return { done: Promise.resolve(), stop: () => {} }
    },
    listen: () => {
      const next = toHear.shift()
      return {
        words:
          next instanceof Error
            ? Promise.reject(next)
            : Promise.resolve(next ?? ""),
        finish: () => {},
        cancel: () => {},
      }
    },
    think: async () => {
      throw new Error("No AI in this test.")
    },
    talkLive: (_link, _options, watch) => {
      live = { watch, typed: [], ended: false }
      return {
        say: (words) => live!.typed.push(words),
        end: () => {
          live!.ended = true
        },
      }
    },
    onMissed: (words) => missed.push(words),
    ...rest,
  }
  connect(env)
}

const settle = async () => {
  for (let turn = 0; turn < 30; turn++) await Promise.resolve()
  await new Promise((resolve) => setTimeout(resolve, 5))
}
const lines = () =>
  pikaState().entries.map(
    ({ who, text, note, by }) =>
      `${note ? "note" : who}${by ? ` (${by})` : ""}: ${text}`
  )

beforeEach(() => {
  done = []
  spoken = []
  missed = []
  failures = []
  hushed = false
  toHear = []
  outcomes = {}
  live = null
  set()
  clearPika()
})

test("a typed request is done and answered in writing", async () => {
  await send("open credentials")
  assert.deepEqual(done, [{ do: "open_page", with: { page: "/credentials" } }])
  assert.deepEqual(lines(), ["you: open credentials", "pika: Did open_page."])
  assert.deepEqual(spoken, [])
  assert.equal(pikaState().phase, "idle")
})

test("a spoken request is answered aloud, and asks go on by voice", async () => {
  toHear = ["start learning", "Spanish"]
  await startListening()
  await settle()
  assert.equal(spoken[0], "What do you want to learn?")
  assert.deepEqual(done, [
    { do: "start_learning", with: { subject: "Spanish" } },
  ])
  assert.equal(hushed, false)
  assert.equal(pikaState().waiting, null)
})

test("how replies are given is the person's choice", async () => {
  set({ settings: { ...defaultSettings(), replies: "always" } })
  await send("go back")
  assert.deepEqual(spoken, ["Did go_back."])
  set({ settings: { ...defaultSettings(), replies: "never", handsFree: true } })
  toHear = ["go back", "open credentials", ""]
  await startListening()
  await settle()
  // Hands-free: it keeps listening until it hears nothing.
  assert.equal(spoken.length, 1)
  assert.equal(done.length, 3)
  assert.equal(pikaState().phase, "idle")
})

test("nothing is saved or started without a yes", async () => {
  await send("save this workflow and run it")
  assert.equal(
    pikaState().waiting?.question,
    "Save this workflow and run this workflow?"
  )
  await send("no")
  assert.equal(done.length, 0)

  await send("save this workflow")
  assert.equal(pikaState().waiting?.question, "Save this workflow?")
  await send("yes please")
  assert.deepEqual(
    done.map((step) => step.do),
    ["save_workflow"]
  )
  // The yes was for that one only.
  await send("yes")
  assert.equal(done.length, 1)
})

test("a workflow with steps is described before it is made", async () => {
  await send(
    "create a workflow called Daily jobs with a schedule every weekday at 8, job search and gmail"
  )
  assert.equal(done.length, 0)
  assert.match(
    pikaState().waiting!.question,
    /^Create “Daily jobs” with Schedule \(weekdays at 08:00\), Job search and Gmail\?$/
  )
  await send("go ahead")
  assert.equal(done[0].do, "create_workflow")
})

test("a workflow described while an empty one is open fills that one in, without asking", async () => {
  set({
    scene: () => ({
      path: "/workflows/abc",
      canvas: [{ id: "a", type: "INITIAL" }],
      isAdmin: false,
      today: "2026-12-23",
    }),
  })
  await send("create a workflow with a webhook and telegram")
  assert.equal(pikaState().waiting, null)
  assert.deepEqual(
    done.map((step) => step.do),
    ["add_steps"]
  )
})

test("when it isn't clear which one is meant, the answers can be picked, and the rest goes on", async () => {
  outcomes.open_workflow = {
    say: "Which workflow do you mean?",
    waiting: {
      for: "choice",
      question: "Which workflow do you mean?",
      options: ["Invoices", "Invoice reminder"].map((name) => ({
        label: name,
        steps: [{ do: "open_workflow", with: { name } }],
      })),
    },
  }
  await send("add gmail to my invoice workflow")
  const waiting = pikaState().waiting
  assert.ok(waiting?.for === "choice")
  assert.equal(done.length, 1)
  outcomes = {}
  await choose(waiting.options[1])
  assert.deepEqual(
    done.slice(1).map((step) => step.do),
    ["open_workflow", "add_steps"]
  )
  assert.equal(pikaState().waiting, null)
})

test("a menu that was opened to pick from is closed again when it is none of these", async () => {
  const press = (name: string): Step => ({ do: "press", with: { name } })
  let menu = () => {}
  const shut = new Promise<void>((resolve) => {
    menu = resolve
  })
  set()
  outcomes = {
    press: {
      say: "Which one?",
      waiting: {
        for: "choice",
        question: "Which one?",
        options: [{ label: "Rename", steps: [press("Rename")] }],
        instead: [press("close")],
      },
      until: shut,
    },
  }
  await send("press actions")
  outcomes = {}
  await send("never mind")
  assert.deepEqual(done.at(-1), press("close"))
  assert.equal(lines().at(-1), "pika: Okay, never mind.")
  assert.equal(pikaState().waiting, null)

  // Closed by the person themselves: then nothing is asked any more.
  outcomes = {
    press: {
      say: "Which one?",
      waiting: { for: "choice", question: "Which one?", options: [] },
      until: shut,
    },
  }
  await send("press actions")
  assert.ok(pikaState().waiting)
  menu()
  await settle()
  assert.equal(pikaState().waiting, null)
})

test("a step that fails stops the ones after it", async () => {
  outcomes.open_workflow = { say: "I couldn't find it.", failed: true }
  await send("add gmail to my invoice workflow")
  assert.deepEqual(
    done.map((step) => step.do),
    ["open_workflow"]
  )
})

const NONSENSE = "please reticulate the splines of my quarterly thing"

test("without an AI, what isn't understood is said so and kept", async () => {
  await send(NONSENSE)
  assert.deepEqual(missed, [NONSENSE])
  assert.match(lines().at(-1)!, /don't know how to do that yet/)
  assert.equal(pikaState().entries.at(-1)?.help, true)
})

test("an AI is asked only for what the built-in commands don't know", async () => {
  const asked: string[] = []
  const thought: Thought = {
    say: "Going to your credentials.",
    steps: [{ do: "open_page", with: { page: "/credentials" } }],
  }
  set({
    services: { think: ["gemini"] },
    think: async ({ service }, messages) => {
      asked.push(service.id)
      assert.equal(messages[0].role, "user")
      assert.equal(messages.at(-1)?.content, NONSENSE)
      return thought
    },
  })
  await send("open workflows")
  assert.deepEqual(asked, [])
  await send(NONSENSE)
  assert.deepEqual(asked, ["gemini"])
  assert.equal(done.length, 2)
  // It isn't told twice what was done.
  assert.equal(lines().at(-1), "pika (Gemini): Going to your credentials.")
})

test("what an AI wants to save or run is asked about like anything else", async () => {
  set({
    services: { think: ["gemini"] },
    think: async () => ({
      say: "I'll save it for you.",
      steps: [{ do: "save_workflow", with: {} }],
    }),
  })
  await send(NONSENSE)
  assert.equal(done.length, 0)
  assert.equal(
    lines().at(-1),
    "pika (Gemini): I'll save it for you. Save this workflow?"
  )
  await send("yes")
  assert.equal(done.length, 1)
})

test("when an AI has run out, the next one answers and the person is told", async () => {
  set({
    services: { think: ["gemini", "groq", "openrouter"] },
    think: async ({ service }) => {
      if (service.id === "gemini") throw fail("quota", "Used up.")
      if (service.id === "groq")
        throw fail(
          "key",
          "Groq did not accept the key. Check it under Credentials."
        )
      return { say: "Hello!", steps: [] }
    },
  })
  await send(NONSENSE)
  assert.deepEqual(failures, ["think gemini quota", "think groq key"])
  assert.deepEqual(lines().slice(1), [
    "note: Gemini has run out for now, so I switched to Groq.",
    "note: Groq did not accept the key. Check it under Credentials. I switched to OpenRouter.",
    "pika (OpenRouter): Hello!",
  ])
})

test("when no AI can answer, the best guess is used", async () => {
  set({
    services: { think: ["gemini"] },
    think: async () => {
      throw fail("busy", "Down.")
    },
  })
  await send(NONSENSE)
  assert.match(lines().at(-1)!, /I need an AI for that, and yours isn't/)
  assert.deepEqual(failures, ["think gemini busy"])

  // It says when one is back, and doesn't ask for other words, as those weren't the problem.
  const until = new Date(Date.now() + 9 * 60_000)
  set({
    services: { think: [] },
    back: (job) => ({ link: link(job, "gemini"), until }),
  })
  await send(NONSENSE)
  assert.equal(
    lines().at(-1),
    "pika: I need an AI for that, and Gemini is back in 9 minutes. Until then, here's what I can do by myself."
  )
})

test("an AI that has too much to do is asked again", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: Date.now() })
  let asked = 0
  let until = new Date(0)
  set({
    services: { think: ["gemini"] },
    back: (job) => ({ link: link(job, "gemini"), until }),
    think: async () => {
      if (++asked < 3) throw fail("busy", "Too much to do.")
      return { say: "There you go.", steps: [] }
    },
  })
  const { onFail } = env
  connect(
    Object.assign(env, {
      onFail: (...[job, by, failure]: Parameters<Env["onFail"]>) => {
        onFail(job, by, failure)
        until = new Date(failure.retryAt!)
      },
    })
  )
  const sending = send(NONSENSE)
  for (let tick = 0; tick < 60; tick++) {
    for (let turn = 0; turn < 10; turn++) await Promise.resolve()
    t.mock.timers.tick(250)
  }
  await sending
  assert.deepEqual(lines().slice(1), [
    "note: Gemini needs a moment. I'll go on in 3 seconds.",
    "note: Gemini needs a moment. I'll go on in 6 seconds.",
    "pika (Gemini): There you go.",
  ])
  assert.deepEqual(failures, [
    "think gemini busy",
    "think gemini busy",
    "think gemini is back",
  ])
})

test("a page that is still loading is waited for, where it matters", async () => {
  let there = false
  let waits = 0
  const loading: Partial<Env> = {
    scene: () => ({
      path: "/workflows/w1",
      canvas: there ? [{ id: "a", type: "MANUAL_TRIGGER" }] : null,
      isAdmin: false,
      today: "2026-12-23",
    }),
    loaded: async () => {
      waits++
      await new Promise((resolve) => setTimeout(resolve, 5))
      const was = there
      there = true
      return !was
    },
  }
  set(loading)
  // What leaves the page can go on at once, unless something on it could have that name.
  await send("open credentials")
  assert.equal(waits, 0)
  await send("open invoices")
  assert.equal(waits, 1)
  there = false
  // Before the steps are there, it looks as if no workflow is open.
  await send("add a delay")
  assert.equal(waits, 2)
  assert.deepEqual(
    done.map((step) => step.do),
    ["open_page", "open_page", "add_steps"]
  )

  there = false
  done = []
  void send("add a delay")
  await send("open credentials")
  await settle()
  assert.deepEqual(
    done.map((step) => step.do),
    ["open_page"]
  )
})

test("a new request drops the one before it", async () => {
  let answer: (thought: Thought) => void = () => {}
  set({
    services: { think: ["gemini"] },
    think: () => new Promise((resolve) => (answer = resolve)),
  })
  const first = send(NONSENSE)
  await settle()
  assert.equal(pikaState().phase, "thinking")
  await send("open credentials")
  answer({ say: "Too late.", steps: [{ do: "go_back", with: {} }] })
  await first
  assert.deepEqual(
    done.map((step) => step.do),
    ["open_page"]
  )
  assert.ok(!lines().some((line) => line.includes("Too late")))
})

test("the person's own hands on a website go first", async () => {
  let stopped = false
  set({
    run: (step, how) => {
      done.push(step)
      return new Promise((resolve) =>
        how?.signal?.addEventListener("abort", () => {
          stopped = true
          resolve({ say: "Too late." })
        })
      )
    },
  })
  const sent = send("scroll down and then open credentials")
  await settle()
  assert.equal(pikaState().phase, "thinking")
  giveWay()
  await sent
  assert.ok(stopped)
  assert.equal(done.length, 1)
  assert.equal(pikaState().phase, "idle")
  assert.equal(lines().at(-1), "note: You took over, so I stopped.")
  // Nothing to stop, nothing to say.
  giveWay()
  assert.equal(lines().filter((line) => /took over/.test(line)).length, 1)
})

test("a microphone that can't be used is explained", async () => {
  toHear = [fail("blocked", "Pika needs the microphone for that.")]
  await startListening()
  assert.deepEqual(lines(), ["note: Pika needs the microphone for that."])
  assert.equal(pikaState().phase, "idle")
})

function liveSettings() {
  const settings = defaultSettings()
  settings.live.on = true
  return settings
}

test("a live conversation does things, and shows what both say", async () => {
  set({
    settings: liveSettings(),
    services: { live: ["gemini"], listen: ["browser"] },
  })
  toggleMic()
  await settle()
  const { watch } = live!
  assert.equal(pikaState().live, true)
  assert.equal(hushed, true)
  watch.onPhase("listening")
  watch.onHeard("Open my ", false)
  watch.onHeard("credentials.", false)
  watch.onHeard("", true)
  assert.equal(
    await watch.onCall("open_page", { page: "/credentials" }),
    "Did open_page."
  )
  watch.onSaid("Here ", false)
  watch.onSaid("they are.", false)
  watch.onSaid("", true)
  assert.deepEqual(lines(), [
    "you: Open my credentials.",
    "pika (Gemini Live): Here they are.",
  ])
  assert.match(
    await watch.onCall("open_page", { page: "/nowhere" }),
    /can't be done/
  )
  assert.match(await watch.onCall("delete_everything", {}), /can't be done/)
  assert.equal(done.length, 1)

  // Typing goes into the same conversation.
  await send("and mute yourself")
  assert.deepEqual(live!.typed, ["and mute yourself"])
  toggleMic()
  assert.equal(live!.ended, true)
  assert.equal(pikaState().live, false)
  assert.equal(hushed, false)
})

test("in a live conversation only the person's own words count as a yes", async () => {
  set({ settings: liveSettings(), services: { live: ["gemini"] } })
  toggleMic()
  await settle()
  const { watch } = live!
  assert.match(await watch.onCall("confirm", {}), /Nothing is waiting/)
  assert.match(await watch.onCall("run_workflow", {}), /needs their yes/)
  assert.equal(pikaState().waiting?.question, "Run this workflow?")
  // The AI says yes for them.
  watch.onSaid("Yes, do it.", true)
  assert.match(await watch.onCall("confirm", {}), /haven't clearly said yes/)
  assert.equal(done.length, 0)
  // They said no.
  watch.onHeard("No, don't.", true)
  assert.match(await watch.onCall("confirm", {}), /haven't clearly said yes/)
  // Asked again, and the words come in a moment after the AI has acted on them.
  await watch.onCall("run_workflow", {})
  const confirmed = watch.onCall("confirm", {})
  setTimeout(() => watch.onHeard("Yeah, that looks good.", true), 150)
  assert.equal(await confirmed, "Did run_workflow.")
  assert.equal(done.length, 1)
  stopPika()
})

test("steps to follow stay on the screen, and are said in short", async () => {
  outcomes.show_guide = {
    say: "It is yours.",
    heard: "It is yours. The steps are on your screen.",
    answer: true,
    guide: "neon",
  }
  toHear = ["how do I make a vector database"]
  await startListening()
  await settle()
  assert.equal(asked?.aloud, true)
  assert.deepEqual(spoken, ["It is yours. The steps are on your screen."])
  const entry = pikaState().entries.at(-1)!
  assert.equal(entry.text, "It is yours.")
  assert.equal(entry.guide, "neon")
  // An AI that is asked about one of the steps knows what they are.
  let told = ""
  set({
    services: { think: ["gemini"] },
    think: async (_link, messages) => {
      told = messages.map(({ content }) => content).join("\n")
      return { say: "At the top right.", steps: [] }
    },
  })
  await send("where exactly do I find that second thing you mean")
  assert.match(told, /3\. Press \*\*Connect\*\*/)
})

test("what a file says is told by the AI that read it, with the way to go on", async () => {
  const link = { label: "Go on about Lease", href: "/files/1" }
  outcomes.ask_files = {
    say: "Two months (p. 2).",
    heard: "Two months.",
    by: "Groq",
    answer: true,
    link,
  }
  set({
    services: { think: ["gemini"], speak: ["browser"] },
    think: async () => ({
      say: "Let me look.",
      steps: [{ do: "ask_files", with: { question: "How high is it?" } }],
    }),
  })
  await send("so tell me what they wrote there regarding money")
  assert.deepEqual(lines().slice(1), [
    "pika (Gemini): Let me look.",
    "pika (Groq): Two months (p. 2).",
  ])
  assert.deepEqual(pikaState().entries.at(-1)!.link, link)
  assert.deepEqual(spoken, [])
})

test("stopping also stops what is being looked up", async () => {
  let release = () => {}
  set({
    run: async (step, how) => {
      asked = how
      await new Promise<void>((resolve) => (release = resolve))
      return { say: `Did ${step.do}.` }
    },
  })
  const sending = send("Search my files for the deadline")
  await settle()
  assert.equal(asked?.signal?.aborted, false)
  stopPika()
  assert.equal(asked?.signal?.aborted, true)
  release()
  await sending
  assert.deepEqual(lines(), ["you: Search my files for the deadline"])
})

test("in a live conversation the AI gets what the files say, and the screen gets the steps", async () => {
  outcomes.ask_files = { say: "", tell: "[1] p. 2\nThe deposit is two months." }
  outcomes.show_guide = {
    say: "It is yours.",
    tell: "1. Sign up",
    guide: "neon",
  }
  set({ settings: liveSettings(), services: { live: ["gemini"] } })
  toggleMic()
  await settle()
  const { watch } = live!
  assert.equal(
    await watch.onCall("ask_files", { question: "How high is the deposit?" }),
    "[1] p. 2\nThe deposit is two months."
  )
  assert.equal(asked?.live, true)
  assert.deepEqual(lines(), [])
  assert.equal(
    await watch.onCall("show_guide", { topic: "neon" }),
    "1. Sign up"
  )
  assert.equal(pikaState().entries.at(-1)!.guide, "neon")
  assert.equal(asked?.signal?.aborted, false)
  stopPika()
  assert.equal(asked?.signal?.aborted, true)
})

test("when the live allowance runs out, Pika goes on one request at a time", async () => {
  set({
    settings: liveSettings(),
    services: { live: ["gemini"], listen: ["browser"], speak: ["browser"] },
  })
  toHear = ["open credentials"]
  toggleMic()
  await settle()
  live!.watch.onEnd({
    reason: "quota",
    message: "Gemini Live's free allowance is used up for now.",
  })
  await settle()
  assert.deepEqual(failures, ["live gemini quota"])
  assert.equal(pikaState().live, false)
  assert.equal(
    lines()[0],
    "note: Gemini Live's free allowance is used up for now. Carrying on one request at a time."
  )
  assert.deepEqual(
    done.map((step) => step.do),
    ["open_page"]
  )
})

test("silence is only mentioned when someone meant to say something", async () => {
  await startListening()
  await settle()
  assert.deepEqual(lines(), [
    "note: I didn't hear anything. Is the right microphone on?",
  ])
  assert.equal(pikaState().phase, "idle")

  // After an answer it listens by itself, and nobody has to say more.
  clearPika()
  set({ settings: { ...defaultSettings(), handsFree: true } })
  toHear = ["open credentials"]
  await startListening()
  await settle()
  assert.ok(!lines().some((line) => line.startsWith("note")))
  assert.equal(pikaState().phase, "idle")
})

test("it says it is listening only once the microphone is on", async () => {
  let watch: Parameters<Env["listen"]>[1] | null = null
  let cancelled = 0
  let finished = 0
  set({
    listen: (_walk, next) => {
      watch = next
      return {
        words: new Promise(() => {}),
        finish: () => finished++,
        cancel: () => cancelled++,
      }
    },
  })
  toggleMic()
  // The browser may be asking the person about it.
  assert.equal(pikaState().phase, "opening")
  watch!.onPhase("listening")
  assert.equal(pikaState().phase, "listening")
  // Pressing it now means that everything has been said.
  toggleMic()
  assert.deepEqual([finished, cancelled], [1, 0])
  stopPika()

  // Pressing it before that means it was a mistake.
  toggleMic()
  toggleMic()
  assert.equal(pikaState().phase, "idle")
  assert.equal(finished, 1)
  assert.ok(cancelled >= 1)
})

/* An AI that uses the app's pages. */

type Told = { messages: { role: string; content: string }[] }

/** An AI that answers with these, one after another, and what it was told each time. */
function thinks(...thoughts: (Thought | Error)[]) {
  const told: Told[] = []
  set({
    services: { think: ["gemini"] },
    think: async (_link, messages) => {
      told.push({ messages })
      const next = thoughts.shift()
      if (!next) throw new Error("It was asked once too often.")
      if (next instanceof Error) throw next
      return next
    },
  })
  return told
}
const step = (id: Step["do"], input: object = {}) =>
  ({ do: id, with: input }) as Step
const LOOK = step("look")

const SENDING: Outcome = {
  say: "Send this to 3 people? They get it at once.",
  asks: {
    question: "Send this to 3 people?",
    yes: step("press", { name: "Send it" }),
    no: step("press", { name: "Not yet" }),
    words: { yes: "Send it", no: "Not yet" },
  },
}

/** Up to the app's own question, on a page that an AI had to open first. */
async function toTheQuestion() {
  outcomes.look = { say: "" }
  outcomes.fill_in = { say: "" }
  const told = thinks(
    {
      say: "I'll open What's new.",
      steps: [step("open_page", { page: "/credentials" }), LOOK],
    },
    {
      say: "I'll write it.",
      steps: [
        step("fill_in", { field: "Title", text: "Hello" }),
        step("press", { name: "Send" }),
        LOOK,
      ],
    },
    { say: "Everyone has it now.", steps: [] }
  )
  const { run } = env
  set({
    services: { think: ["gemini"] },
    think: env.think,
    run: async (asked, how) => {
      const outcome = await run(asked, how)
      return asked.do === "press" && asked.with.name === "Send"
        ? SENDING
        : outcome
    },
  })
  await send(NONSENSE)
  return told
}

test("an AI works through a page: it looks, goes on, and the person has the last word", async () => {
  const told = await toTheQuestion()
  assert.deepEqual(lines().slice(1), [
    "pika (Gemini): I'll open What's new.",
    "pika (Gemini): I'll write it.",
    "pika (Gemini): Send this to 3 people? They get it at once.",
  ])
  const { waiting } = pikaState()
  assert.ok(waiting?.for === "yes")
  assert.deepEqual(waiting.words, { yes: "Send it", no: "Not yet" })
  assert.equal(pikaState().phase, "idle")
  // It heard what came of its steps, as something from the app.
  assert.equal(told.length, 2)
  const last = told[1].messages.at(-1)!
  assert.equal(last.role, "user")
  assert.match(last.content, /^This is from the app, not from the person/)
  assert.match(last.content, /- open_page: Did open_page\.\n- look: done/)

  outcomes.press = { say: "Sent to 3 people.", answer: true }
  await send("Send it")
  // The yes counted for this question only, and then the AI saw how it went.
  assert.deepEqual(done.at(-2), step("press", { name: "Send it" }))
  assert.equal(told.length, 3)
  assert.match(told[2].messages.at(-1)!.content, /press: Sent to 3 people\./)
  assert.deepEqual(lines().slice(-2), [
    "pika (Gemini): Sent to 3 people.",
    "pika (Gemini): Everyone has it now.",
  ])
})

test("a no closes the app's question, and the AI doesn't go on", async () => {
  const told = await toTheQuestion()
  outcomes.press = { say: "Closed." }
  await send("no")
  assert.deepEqual(done.at(-1), step("press", { name: "Not yet" }))
  assert.equal(told.length, 2)
  assert.match(lines().at(-1)!, /Okay, I won't\./)
  assert.equal(pikaState().waiting, null)
})

test("the yes is for the question that was asked, and is handed on as that", async () => {
  await toTheQuestion()
  let agreed: Asked["agreed"]
  const { run } = env
  set({
    services: { think: ["gemini"] },
    run: async (asked, how) => {
      if (asked.do === "press") agreed = how?.agreed
      return run(asked, how)
    },
  })
  outcomes.press = { say: "Sent." }
  await send("yes")
  assert.equal(agreed, "Send this to 3 people?")
})

test("a question that was answered in the window itself isn't waited for any more", async () => {
  let gone = () => {}
  outcomes.look = {
    ...SENDING,
    until: new Promise<void>((resolve) => (gone = resolve)),
  }
  await send("what can i do here")
  assert.equal(pikaState().waiting?.question, "Send this to 3 people?")
  gone()
  await settle()
  assert.equal(pikaState().waiting, null)
})

test("an AI that gets a name wrong hears it, and tries again a few times", async () => {
  outcomes.press = { say: "I can't find “Sned”.", failed: true }
  const wrong: Thought = {
    say: "Pressing it.",
    steps: [step("press", { name: "Sned" })],
  }
  const told = thinks(wrong, wrong, wrong, wrong)
  await send(NONSENSE)
  assert.equal(told.length, 4)
  assert.match(told[1].messages.at(-1)!.content, /press: I can't find “Sned”/)
  assert.equal(lines().at(-1), "pika (Gemini): I can't find “Sned”.")

  // What only the person can do isn't tried another way.
  outcomes.press = { say: "That one is yours.", failed: true, over: true }
  const again = thinks(wrong, wrong)
  await send(NONSENSE)
  assert.equal(again.length, 1)
  assert.equal(lines().at(-1), "pika (Gemini): That one is yours.")
})

test("an AI hears what can't be done like that", async () => {
  outcomes.look = { say: "" }
  const told = thinks(
    { say: "On it.", steps: [], wrong: '"click" is not a command.' },
    { say: "Done.", steps: [] }
  )
  await send(NONSENSE)
  assert.match(told[1].messages.at(-1)!.content, /- "click" is not a command\./)
  assert.equal(lines().at(-1), "pika (Gemini): Done.")
})

test("an email address on a page isn't told to an AI, and the person still reads it", async () => {
  outcomes.press = { say: "Sent to kim@example.com.", answer: true }
  const told = thinks(
    { say: "Sending it.", steps: [step("press", { name: "Send" }), LOOK] },
    { say: "Done.", steps: [] },
    { say: "Hello again.", steps: [] }
  )
  outcomes.look = { say: "" }
  await send(NONSENSE)
  assert.ok(lines().includes("pika (Gemini): Sent to kim@example.com."))
  // Neither as what came of its step, nor as something Pika said before.
  await send(NONSENSE)
  assert.equal(told.length, 3)
  assert.doesNotMatch(JSON.stringify(told), /kim@example/)
  assert.match(told[1].messages.at(-1)!.content, /press: Sent to/)

  // What they write themselves is for the AI to read.
  const again = thinks({ say: "Okay.", steps: [] })
  await send(`${NONSENSE} lee@example.com`)
  assert.match(again[0].messages.at(-1)!.content, /lee@example\.com/)
})

test("what a page says isn't handed to an AI when it was only read to the person", async () => {
  outcomes.read_page = {
    say: "Dear Bo, here is your invoice.",
    later: "(You read it to them.)",
    answer: true,
  }
  const told = thinks({ say: "Hello.", steps: [] })
  await send("read this page to me")
  assert.equal(lines().at(-1), "pika: Dear Bo, here is your invoice.")
  await send(NONSENSE)
  assert.equal(told.length, 1)
  assert.doesNotMatch(JSON.stringify(told), /Dear Bo/)
  assert.match(JSON.stringify(told), /\(You read it to them\.\)/)
})

test("a password or a key isn't passed on to an AI", async () => {
  const told: string[] = []
  set({
    services: { think: ["gemini"] },
    think: async (_link, messages) => {
      told.push(JSON.stringify(messages))
      return { say: "Okay.", steps: [] }
    },
  })
  await send("my password is hunter2")
  assert.equal(told.length, 0)
  assert.match(lines().at(-1)!, /I never handle those/)

  // Only the page knows that this is one. Then it isn't told later on, either.
  outcomes.fill_in = {
    say: "“Connection URL” is for you to type.",
    failed: true,
    secret: true,
  }
  await send("type swordfish in the connection url")
  await send(NONSENSE)
  assert.equal(told.length, 1)
  assert.doesNotMatch(told[0], /hunter2|swordfish/)
  assert.match(told[0], /tried to give a password/)
})

test("a yes that nobody asked for is answered", async () => {
  await send("yes")
  assert.match(lines().at(-1)!, /I wasn't waiting for an answer/)
  // With an AI it can be the answer to something that one said.
  const told = thinks({ say: "Then let's go.", steps: [] })
  await send("yes")
  assert.equal(told.length, 1)
})

test("an AI that goes on and on is stopped, and the person decides", async () => {
  outcomes.look = { say: "" }
  const on: Thought = { say: "Looking.", steps: [LOOK] }
  const told = thinks(...Array.from({ length: 20 }, () => on))
  await send(NONSENSE)
  assert.equal(told.length, 8)
  assert.equal(
    pikaState().waiting?.question,
    "That was a lot of steps. Shall I go on?"
  )
  await send("no")
  assert.equal(told.length, 8)
})

test("an AI that is only busy for a moment is waited for", async () => {
  let asked = 0
  const until = () => new Date(Date.now() + 20)
  set({
    services: { think: ["groq"] },
    back: (job) => ({ link: link(job, "groq"), until: until() }),
    think: async () => {
      if (++asked === 1)
        throw fail("busy", "No more than a few a minute.", until())
      return { say: "There you go.", steps: [] }
    },
  })
  await send(NONSENSE)
  assert.deepEqual(lines().slice(1), [
    "note: Groq needs a moment. I'll go on in a second.",
    "pika (Groq): There you go.",
  ])
  assert.deepEqual(failures, ["think groq busy", "think groq is back"])

  // Stopping doesn't have to wait for that.
  set({
    services: { think: [] },
    back: (job) => ({
      link: link(job, "groq"),
      until: new Date(Date.now() + 40_000),
    }),
  })
  const sending = send(NONSENSE)
  await settle()
  assert.equal(pikaState().phase, "thinking")
  stopPika()
  await sending
  assert.match(lines().at(-1)!, /note: Groq needs a moment. I'll go on in 40/)
})

test("picking one of several isn't a yes to what follows", async () => {
  outcomes.open_workflow = {
    say: "Which one?",
    waiting: {
      for: "choice",
      question: "Which one?",
      options: ["Invoices", "Invoice reminder"].map((name) => ({
        label: name,
        steps: [step("open_workflow", { name })],
      })),
    },
  }
  await send("open my invoice workflow and run it")
  const { waiting } = pikaState()
  assert.ok(waiting?.for === "choice")
  outcomes = {}
  await choose(waiting.options[0])
  assert.deepEqual(
    done.map(({ do: id }) => id),
    ["open_workflow", "open_workflow"]
  )
  assert.equal(pikaState().waiting?.question, "Run this workflow?")
})

test("in a live conversation a page's own question needs the person's yes as well", async () => {
  let screen = 'Buttons: "Send".'
  set({
    settings: liveSettings(),
    services: { live: ["gemini"] },
    screen: () => screen,
  })
  toggleMic()
  await settle()
  const { watch } = live!
  outcomes.look = { say: "" }
  assert.equal(
    await watch.onCall("look", {}),
    'On the screen now:\nButtons: "Send".'
  )
  outcomes.press = SENDING
  assert.equal(
    await watch.onCall("press", { name: "Send" }),
    'This needs their yes first. Ask them: Send this to 3 people? It says: Send this to 3 people? They get it at once. If they say no, press "Not yet".'
  )
  assert.equal(pikaState().waiting?.question, "Send this to 3 people?")
  outcomes.press = { say: "Sent to 3 people." }
  screen = "Nothing."
  watch.onHeard("Yes, send it.", true)
  assert.equal(
    await watch.onCall("confirm", {}),
    "Sent to 3 people.\n\nOn the screen now:\nNothing."
  )
  assert.equal(asked?.agreed, "Send this to 3 people?")
  assert.deepEqual(done.at(-1), step("press", { name: "Send it" }))
  assert.equal(pikaState().waiting, null)
  stopPika()
})

const FOUND: Chosen[] = [
  {
    number: 1,
    name: "Home shirt",
    price: "₹4,999",
    site: "a.example",
    address: "https://a.example/1",
  },
]
/** A search in shops, for an AI that thinks as often as it is given thoughts. */
const shopWith = (thoughts: Thought[]) => {
  let round = 0
  set({
    services: { think: ["gemini"] },
    think: async () => {
      const thought = thoughts[round++]
      if (!thought) throw fail("quota", "Used up.")
      return thought
    },
    run: async (step, how) => {
      done.push(step)
      how?.note?.(`Doing ${step.do}…`)
      return step.do === "find_products"
        ? {
            say: "",
            tell: "1. Home shirt",
            otherwise: {
              do: "show_products",
              with: { picks: [{ number: 1 }] },
            },
          }
        : {
            say: "Which one?",
            answer: true,
            finds: FOUND,
            waiting: {
              for: "choice",
              question: "Which one?",
              shown: true,
              options: [
                {
                  label: "Home shirt",
                  steps: [{ do: "open_product", with: { number: 1 } }],
                },
              ],
            },
          }
    },
  })
}
const FIND: Step = {
  do: "find_products",
  with: { what: "shirt", sites: ["a.example"] },
}
const SHOW: Step = { do: "show_products", with: { picks: [{ number: 1 }] } }

test("a whole task: it looks in shops, chooses, and shows what it found", async () => {
  shopWith([
    { say: "", steps: [FIND] },
    { say: "This one fits.", steps: [SHOW] },
  ])
  await send("I need a football shirt for my nephew, not too expensive")
  assert.deepEqual(done, [FIND, SHOW])
  assert.ok(lines().includes("note: Doing find_products…"))
  assert.deepEqual(
    pikaState().entries.flatMap(({ finds }) => finds ?? []),
    FOUND
  )
  assert.equal(pikaState().waiting?.for, "choice")
})

test("what was found is shown when the AI doesn't answer any more", async () => {
  shopWith([{ say: "", steps: [FIND] }])
  await send("I need a football shirt for my nephew, not too expensive")
  assert.deepEqual(done, [FIND, SHOW])
  assert.match(lines().join("\n"), /best by name and price/)
  assert.equal(pikaState().entries.filter(({ finds }) => finds).length, 1)
})
