/**
 * One conversation with Pika: hearing a request, working out what it means, doing it and answering. It belongs to no
 * page and knows nothing of React, so it carries on while pages change, and it can be tested with stand-ins for the
 * microphone, the voices and the AIs.
 */
import { useSyncExternalStore } from "react"
import { readYesNo, saysYes } from "../lib/answers"
import {
  failureOf,
  switchedText,
  whenBack,
  type Failure,
  type Link,
} from "../lib/chain"
import { intoBlank } from "../lib/canvas"
import {
  asksFirst,
  isPageStep,
  toStep,
  usesScreen,
  type Step,
} from "../lib/commands"
import { respond, type Turn, type Waiting } from "../lib/conversation"
import { listed, pageLabel, questionBefore } from "../lib/describe"
import type { Chosen } from "../lib/finds"
import { GUIDES, guideText, type GuideId } from "../lib/guides"
import type { Option, Scene } from "../lib/meaning"
import type { Thought, View } from "../lib/prompt"
import { withoutEmails } from "../lib/screen"
import { hasSecret, withoutSecrets } from "../lib/secrets"
import type { Job } from "../services"
import type { PikaSettings } from "../settings"
import type { Message } from "./api"
import type { Listening } from "./listen"
import type { LiveTalk } from "./live"
import type { Asked, Outcome } from "./runner"
import type { Saying } from "./speak"

export type Phase =
  | "idle"
  | "connecting"
  /** The microphone is being turned on. The browser may be asking the person whether it can. */
  | "opening"
  | "listening"
  /** The microphone is off, and the recording is being turned into words. */
  | "hearing"
  | "thinking"
  | "speaking"

export type Entry = {
  id: number
  who: "you" | "pika"
  text: string
  /** The AI that answered. None: Pika's own commands. */
  by?: string
  /** A quiet line about something that changed, like another service taking over. */
  note?: boolean
  /** Shown with everything Pika can do under it. */
  help?: boolean
  /** Shown with the steps for setting something up under it. */
  guide?: GuideId
  /** Where there is more of it. */
  link?: { label: string; href: string }
  /** What an AI hears of it later on, where the text isn't for one. */
  later?: string
  /** What Pika found in shops, shown as cards. */
  finds?: Chosen[]
}

export type PikaState = {
  phase: Phase
  /** A live conversation is going on. */
  live: boolean
  entries: Entry[]
  /** What Pika asked and hasn't heard back about. */
  waiting: Waiting | null
  /** The words as they are being said. */
  heard: string
}

/** What the conversation needs from the app around it. */
export type Env = {
  /** Whose conversation it is. */
  owner: string
  settings: PikaSettings
  /** The services that can do a job right now, in the person's order. */
  links: (job: Job) => Link[]
  /** The first one that has run out, or had too much to do, and can do it again by itself. */
  back: (job: Job) => { link: Link; until: Date } | null
  scene: () => Scene
  /** Looks at the website that is open in the live browser, if there is one, for `scene` and `screen` to tell. */
  see: () => Promise<void>
  /** Waits for a page that is still being loaded. False: there was nothing to wait for. */
  loaded: () => Promise<boolean>
  view: () => Promise<View>
  /** What is on the screen now, for an AI. */
  screen: () => string
  run: (step: Step, asked?: Asked) => Promise<Outcome>
  /** A service could not do it, so it may have to rest. */
  onFail: (job: Job, link: Link, failure: Failure) => void
  /** It could after all, so it doesn't have to rest any more. */
  onBack: (job: Job, link: Link) => void
  /** Music is turned down while the microphone is on or Pika speaks. */
  hush: (on: boolean) => void
  /** Browsers only allow sound that starts from a click or a key. */
  unlock: () => void
  speak: (
    text: string,
    walk: {
      links: Link[]
      language: string
      speed: number
      onFail: (link: Link, failure: Failure, next: Link | null) => void
    }
  ) => Saying
  listen: (
    walk: {
      links: Link[]
      language: string
      onFail: (link: Link, failure: Failure, next: Link | null) => void
    },
    watch: {
      onWords: (words: string) => void
      onPhase: (phase: "opening" | "listening" | "hearing") => void
    }
  ) => Listening
  think: (
    link: Link,
    messages: Message[],
    view: View,
    signal: AbortSignal
  ) => Promise<Thought>
  talkLive: (
    link: Link,
    options: { view: View; language: string },
    watch: {
      onPhase: (phase: "connecting" | "listening" | "speaking") => void
      onHeard: (words: string, done: boolean) => void
      onSaid: (words: string, done: boolean) => void
      onCall: (name: string, input: unknown) => Promise<string>
      onEnd: (failure: Failure | null) => void
    }
  ) => LiveTalk
  /** A request nothing here understood, kept on this device. */
  onMissed: (words: string) => void
}

const START: PikaState = {
  phase: "idle",
  live: false,
  entries: [],
  waiting: null,
  heard: "",
}

let state = START
let env: Env | null = null
const listeners = new Set<() => void>()

let saying: Saying | null = null
let listening: Listening | null = null
let thinking: AbortController | null = null
let talk: LiveTalk | null = null
/** Goes up with every request. Work for an older one stops as soon as it notices. */
let current = 0
/** The request was said, so the music stays low until it is over. */
let byVoice = false
let lastEntry = 0

/** Something an AI is working on. It does a few steps, sees what came of them, and goes on until it is done. */
type Work = {
  /** What was said up to the request. */
  before: Message[]
  /** What the AI answered each time, and what it was told came of that. */
  since: Message[]
  /** What came of its last steps so far. */
  came: string[]
  /** How often it has been asked by now. */
  rounds: number
  /** How often something didn't work, and it got to try that another way. */
  failures: number
  /** How often it had to wait for an AI. */
  waits: number
  /** How often in a row it has asked again, not knowing when the AI can answer. */
  again: number
  /** The AI that is at it. */
  by: string
  /** What to do with what there is, when no AI goes on. */
  otherwise?: Step
}
/** Work that is held up by a question to the person. */
let held: { waiting: Waiting; work: Work } | null = null

/** What an AI was working on when it asked this, if it was one that did. */
function takeUp(waiting: Waiting | null): Work | undefined {
  const work = waiting && held?.waiting === waiting ? held.work : undefined
  held = null
  return work
}

function set(patch: Partial<PikaState>) {
  state = { ...state, ...patch }
  env?.hush(
    state.live ||
      state.phase === "speaking" ||
      (byVoice && state.phase !== "idle")
  )
  listeners.forEach((listener) => listener())
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
export const pikaState = () => state
export const usePikaState = () =>
  useSyncExternalStore(subscribe, pikaState, () => START)

/** Called whenever something around it has changed: the page, the settings, a key. */
export function connect(next: Env) {
  const someoneElse = env !== null && env.owner !== next.owner
  env = next
  if (someoneElse) clearPika()
}

/** Long conversations are cut, so the page doesn't slow down. */
const KEPT = 120

function add(entry: Omit<Entry, "id">): number {
  const id = ++lastEntry
  set({ entries: [...state.entries, { ...entry, id }].slice(-KEPT) })
  return id
}

const note = (text: string) => add({ who: "pika", text, note: true })

/** What they said last had a password in it. An AI doesn't hear that later on. */
function keepToThem() {
  const last = state.entries.findLast(({ who }) => who === "you")
  set({
    entries: state.entries.map((entry) =>
      entry === last
        ? { ...entry, later: "(They tried to give a password or a key.)" }
        : entry
    ),
  })
}

/** Stops whatever is going on, for a new request. */
function begin() {
  saying?.stop()
  listening?.cancel()
  thinking?.abort()
  saying = null
  listening = null
  thinking = null
  return ++current
}

const stale = (mine: number) => mine !== current

export function stopPika() {
  begin()
  talk?.end()
  talk = null
  set({ phase: "idle", live: false, heard: "" })
}

/** The person goes on by themselves where Pika was at work. A live conversation stays: there the AI hears of it. */
export function giveWay() {
  if (talk || state.phase !== "thinking") return
  begin()
  held = null
  set({ phase: "idle" })
  note("You took over, so I stopped.")
}

export function clearPika() {
  stopPika()
  set({ entries: [], waiting: null })
}

/** Tells the person that another service took over, and has the one that failed rest. */
const failing =
  (job: Job) => (link: Link, failure: Failure, next: Link | null) => {
    env?.onFail(job, link, failure)
    const to = next?.service.name ?? null
    note(
      failure.reason === "quota" || failure.reason === "busy"
        ? switchedText(link.service.name, failure.reason, to)
        : `${failure.message}${to ? ` I switched to ${to}.` : ""}`
    )
  }

/* Answering. */

type How = {
  /** The request this is for. */
  mine: number
  /** It was said, not typed. */
  aloud: boolean
  by?: string
  /** What is said aloud, where that isn't what is shown. */
  heard?: string
  /** The conversation is over: don't listen again after it. */
  last?: boolean
  /** What an AI is working on, if this is part of that. */
  work?: Work
} & Under

/** What comes with something Pika said. */
type Under = Pick<Entry, "help" | "guide" | "link" | "later" | "finds">

async function reply(
  text: string,
  { mine, aloud, by, heard = text, last, help, guide, link, later, finds }: How
) {
  if (stale(mine) || !env) return
  if (text) add({ who: "pika", text, by, help, guide, link, later, finds })
  const { replies, language, speed, handsFree } = env.settings
  const speaks =
    Boolean(heard) &&
    (replies === "always" || (replies === "voice" && aloud)) &&
    env.links("speak").length > 0
  if (speaks) {
    set({ phase: "speaking" })
    saying = env.speak(heard, {
      links: env.links("speak"),
      language,
      speed,
      onFail: failing("speak"),
    })
    await saying.done
    if (stale(mine)) return
    saying = null
  }
  set({ phase: "idle" })
  // It asked something, or the person wants to keep talking: no need to press the button again.
  if (aloud && !last && (handsFree || (speaks && state.waiting)))
    void startListening(true)
}

/** These take a while, so what an AI said it was going to do is shown meanwhile. */
const isSlow = (step: Step) =>
  /^(ask_files|open_site|search_web|use_browser|find_products|open_product)$/.test(
    step.do
  ) || isPageStep(step)
/** After these an AI goes on with what it has seen. */
const sees = (step: Step) => /^(look|read_page|find_products)$/.test(step.do)
const LOOK: Step = { do: "look", with: {} }

/** Enough for filling in a form on another page and sending it, with a few wrong turns. */
const MOST_ROUNDS = 8
const MOST_FAILURES = 4
const MOST_WAITS = 4

/** Asks the person something. What an AI was working on waits for the answer. */
function wait(waiting: Waiting, work?: Work, until?: Promise<void>) {
  set({ waiting })
  held = work ? { waiting, work } : null
  void until?.then(() => {
    if (state.waiting === waiting) set({ waiting: null })
  })
}

/** What a page wants to know before it goes on, as a question to answer here. */
const waitingOn = (
  { question, yes, no, words }: NonNullable<Outcome["asks"]>,
  rest: Step[] = []
): Waiting => ({
  for: "yes",
  question,
  steps: [yes, ...rest],
  once: true,
  instead: no && [no],
  words,
})

/** Does the steps in order, up to one that has to be asked about first. */
async function perform(
  steps: Step[],
  how: How & {
    /** The person has agreed to these steps, or to one question about the first. */
    agreed?: true | string
    after?: Step[]
    /** What an AI said it was going to do. */
    lead?: string
  }
): Promise<void> {
  const { mine, agreed, after = [], lead, aloud, work } = how
  const all = [...steps, ...after]
  const said: string[] = []
  const heard: string[] = []
  /** The same for an AI, later on. */
  const kept: string[] = []
  const tell = (text: string, spoken = text, later = text) => {
    if (text) said.push(text)
    if (spoken) heard.push(spoken)
    if (later) kept.push(later)
  }
  const later = () =>
    kept.join(" ") === said.join(" ") ? undefined : kept.join(" ")
  let by = how.by ?? work?.by
  let under: Under = {}
  const shown = lead && steps.some(isSlow)
  if (shown) add({ who: "pika", text: lead, by })
  else if (lead) tell(lead)
  /** An AI goes on by itself. What there was to tell up to here is shown now. */
  const carryOn = (at: Work) => {
    const text = said.join(" ")
    if (text) add({ who: "pika", text, by, ...under, later: later() })
    return goOn(at, { mine, aloud })
  }
  const stopping = new AbortController()
  thinking = stopping
  for (const [index, asked] of all.entries()) {
    const step = intoBlank(asked, env!.scene().canvas)
    const rest = all.slice(index + 1)
    const hasYes = agreed === true && index < steps.length
    if (!hasYes && asksFirst(step)) {
      const left = [step, ...rest]
      const question = questionBefore(left.filter(asksFirst))
      wait({ for: "yes", question, steps: left }, work)
      tell(question)
      break
    }
    set({ phase: "thinking" })
    const outcome = await env!.run(step, {
      aloud,
      signal: stopping.signal,
      agreed: index === 0 ? agreed : undefined,
      reader: work?.by,
      said: ownWords(),
      note: (text) => {
        if (!stale(mine)) note(text)
      },
    })
    if (stale(mine)) return
    const { waiting, asks, until } = outcome
    if (outcome.secret) keepToThem()
    if (work) {
      work.otherwise =
        step.do === "show_products"
          ? undefined
          : (outcome.otherwise ?? work.otherwise)
      const came = outcome.tell ?? withoutEmails(outcome.say)
      work.came.push(`${step.do}: ${came || "done"}`)
      if ((sees(step) || outcome.goesOn) && !outcome.failed && !asks)
        return carryOn(work)
      // It got the name of a button wrong, say. That is for the AI to put right, a few times.
      const lost =
        (isPageStep(step) ||
          /^(find_products|show_products|open_product|open_site)$/.test(
            step.do
          )) &&
        outcome.failed &&
        !outcome.over &&
        !waiting
      if (lost && ++work.failures < MOST_FAILURES) return carryOn(work)
    }
    // An AI has said what it is going to do; only what it couldn't know is added.
    if (
      !lead ||
      outcome.failed ||
      outcome.answer ||
      waiting ||
      asks ||
      outcome.help
    )
      tell(outcome.say, outcome.heard, outcome.later)
    by = outcome.by ?? by
    under = {
      help: outcome.help ?? under.help,
      guide: outcome.guide ?? under.guide,
      link: outcome.link ?? under.link,
      finds: outcome.finds ?? under.finds,
    }
    if (asks) {
      wait(waitingOn(asks, rest), work, until)
      break
    }
    if (waiting?.for === "yes") wait(waiting)
    else if (waiting) {
      wait(
        waiting.for === "choice" ? { ...waiting, after: rest } : waiting,
        work,
        until
      )
      break
    }
    if (outcome.failed) break
  }
  await reply(said.join(" "), {
    ...how,
    ...under,
    by,
    later: later(),
    heard: heard.join(" ") || (shown ? lead : ""),
  })
}

/** Lets an AI go on, now that it knows what came of its last steps. */
async function goOn(work: Work, how: How): Promise<void> {
  if (work.rounds >= MOST_ROUNDS) {
    work.rounds = 0
    work.failures = 0
    const question = "That was a lot of steps. Shall I go on?"
    wait({ for: "yes", question, steps: [LOOK] }, work)
    return reply(question, { ...how, by: work.by })
  }
  work.since.push({ role: "user", content: cameOf(work.came) })
  const { otherwise } = work
  if ((await think(work, how)) || stale(how.mine)) return
  if (otherwise)
    return perform([otherwise], {
      ...how,
      lead: "The AI doesn't answer any more, so these are the best by name and price.",
    })
  await reply(
    "I got this far, and now the AI doesn't answer any more. Tell me how to go on, or try again in a moment.",
    how
  )
}

/** For an AI: what came of what it wanted done. */
const cameOf = (came: string[]) =>
  `This is from the app, not from the person. What came of your steps:
${came.map((line) => `- ${line}`).join("\n")}
What is on the screen now is in your instructions. Go on with what they asked for. When it is done, tell them in a sentence, with no steps.`.slice(
    0,
    MOST_WORDS
  )

const LOST =
  "I don't know how to do that yet. Here's what I can do, or connect an AI in my settings and just tell me what you need."
const LOST_WITH_AI = "I couldn't work that out. Can you say it another way?"
const SECRET =
  "That looks like a password or a key, and I never handle those. Keep passwords in Secret Keeper, where no AI sees them. Keys for your workflows go under Credentials."
const NO_AI_NOW =
  "I need an AI for that, and yours isn't working right now. My settings show what is wrong. Until then, here's what I can do by myself."

/** None of the AIs can answer. Says when one can again. */
function withoutAi() {
  const back = env!.back("think")
  return back
    ? `I need an AI for that, and ${back.link.service.name} is back ${whenBack(back.until)}. Until then, here's what I can do by myself.`
    : NO_AI_NOW
}

async function follow(turn: Turn, words: string, how: How): Promise<void> {
  const { mine } = how
  switch (turn.kind) {
    case "do": {
      const { steps, agreed, after, lead } = turn
      // Only a yes goes on with what the AI was working on.
      const work = agreed && !lead ? how.work : undefined
      return perform(steps, { ...how, agreed, after, lead, work })
    }
    case "say":
      return reply(turn.text, how)
    case "stop":
      return reply(turn.bye ? "Bye for now." : "", { ...how, last: true })
    case "wait": {
      const said: string[] = []
      for (const step of turn.first ?? []) {
        const outcome = await env!.run(step, { aloud: how.aloud })
        if (stale(mine)) return
        said.push(outcome.say)
        if (outcome.failed) return reply(said.join(" "), how)
      }
      set({ waiting: turn.waiting })
      return reply([...said, turn.waiting.question].join(" "), how)
    }
    case "unsure": {
      if (hasSecret(words))
        return turn.guess ? follow(turn.guess, words, how) : reply(SECRET, how)
      const hasAi = env!.links("think").length > 0
      // What is only a guess is better than waiting for an AI.
      if (hasAi || (!turn.guess && soon())) {
        const work: Work = {
          before: recent(),
          since: [],
          came: [],
          rounds: 0,
          failures: 0,
          waits: turn.guess ? MOST_WAITS : 0,
          again: 0,
          by: "",
        }
        if ((await think(work, how)) || stale(mine)) return
      }
      if (turn.guess) return follow(turn.guess, words, how)
      if (turn.again) {
        set({ waiting: turn.again })
        return reply(`Sorry, I didn't get that. ${turn.again.question}`, how)
      }
      const resting = hasAi || env!.back("think") !== null
      if (!resting && readYesNo(words) !== null)
        return reply(
          "I wasn't waiting for an answer. What would you like to do?",
          how
        )
      env!.onMissed(words)
      return reply(resting ? withoutAi() : LOST, { ...how, help: true })
    }
  }
}

/** The most an AI takes of one message, and of all of them (see app/api/pika/chat). */
const MOST_WORDS = 6_000

/** What was said lately, as an AI takes it: it starts with the person and ends with what they just said. */
function recent(): Message[] {
  const messages: Message[] = []
  for (const { who, text, guide, later = text } of state.entries
    .filter((entry) => !entry.note && entry.text)
    .slice(-12)) {
    const role = who === "you" ? "user" : "assistant"
    // What Pika said can have come from a page. With the steps it showed, so it can help with one of them.
    const words = who === "you" ? withoutSecrets(later) : withoutEmails(later)
    const content = (
      guide ? `${words}\n${guideText(GUIDES[guide])}` : words
    ).slice(0, 2000)
    const last = messages.at(-1)
    // While it works it says more than one thing after another.
    if (last?.role === role)
      last.content = `${last.content}\n${content}`.slice(0, MOST_WORDS)
    else messages.push({ role, content })
  }
  const first = messages.findIndex((message) => message.role === "user")
  return messages.slice(Math.max(first, 0))
}

/** What the person has said themselves lately. */
const ownWords = () =>
  state.entries
    .filter(({ who, note }) => who === "you" && !note)
    .slice(-4)
    .map(({ text }) => text)
    .join("\n")

/** Worth waiting for: a free plan only takes so much in a minute. */
const SOON_MS = 45_000
/** An AI that has too much to do often answers when it is asked again a little later. */
const AGAIN_MS = 3_000
const MOST_AGAIN = 2

/** Where no AI can answer now: one that can in a moment. */
function soon() {
  const back = env!.back("think")
  return back && back.until.getTime() - Date.now() < SOON_MS ? back : null
}

/** Waits for an AI that can go on in a moment. Null when there is none, or it has waited enough. */
async function waitForAi(work: Work, signal: AbortSignal) {
  const next = work.waits < MOST_WAITS ? soon() : null
  if (!next) return null
  work.waits++
  const left = Math.max(next.until.getTime() - Date.now(), 0)
  const seconds = Math.max(Math.ceil(left / 1000), 1)
  note(
    `${next.link.service.name} needs a moment. I'll go on in ${seconds === 1 ? "a second" : `${seconds} seconds`}.`
  )
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, left + 200)
    signal.addEventListener("abort", () => {
      clearTimeout(timer)
      resolve()
    })
  })
  return next.link
}

/** Asks the first AI in the list that answers, and does what it says. False: none of them did. */
async function think(work: Work, how: How): Promise<boolean> {
  const { mine } = how
  const links = env!.links("think")
  const ready = links.length
  set({ phase: "thinking" })
  const stopping = new AbortController()
  thinking = stopping
  if (!ready) {
    const link = await waitForAi(work, stopping.signal)
    if (!link || stale(mine)) return false
    links.push(link)
  }
  const view = await env!.view()
  // The oldest rounds are left out, always with an answer and what came of it together.
  const messages = [...work.before, ...work.since.slice(-2 * MOST_ROUNDS)]
  // The list grows by one that has to be waited for, once all have been tried.
  for (let at = 0; at < links.length; at++) {
    const link = links[at]
    if (stale(mine)) return false
    let thought: Thought
    try {
      thought = await env!.think(link, messages, view, stopping.signal)
    } catch (error) {
      if (stale(mine)) return false
      const failure = { ...failureOf(error) }
      const next = links[at + 1] ?? null
      if (
        !next &&
        work.waits < MOST_WAITS &&
        failure.reason === "busy" &&
        !failure.retryAt &&
        work.again < MOST_AGAIN
      )
        failure.retryAt = new Date(
          Date.now() + AGAIN_MS * ++work.again
        ).toISOString()
      if (next || work.waits >= MOST_WAITS || !failure.retryAt) {
        failing("think")(link, failure, next)
        continue
      }
      env!.onFail("think", link, failure)
      const again = await waitForAi(work, stopping.signal)
      if (stale(mine)) return false
      if (again) links.push(again)
      else note(switchedText(link.service.name, failure.reason, null))
      continue
    }
    if (stale(mine)) return false
    if (at >= ready) env!.onBack("think", link)
    const { say, steps, wrong } = thought
    work.again = 0
    work.by = link.service.name
    work.rounds++
    work.came = wrong ? [wrong] : []
    work.since.push({
      role: "assistant",
      content: JSON.stringify({ say, steps }).slice(0, MOST_WORDS),
    })
    if (!wrong) await perform(steps, { ...how, lead: say, work })
    else if (++work.failures < MOST_FAILURES)
      // It hears what can't be done like that, once it has seen what came of the rest.
      await perform([...steps, LOOK], { ...how, lead: say, work })
    else await reply(LOST_WITH_AI, { ...how, by: work.by })
    return true
  }
  return false
}

/* Asking. */

/**
 * Whether it can mean something else once the page is there. "Open credentials" can't, but "open invoices" is a
 * workflow in the list as easily as another name for Billing.
 */
const hangsOnPage = (turn: Turn, said: string) =>
  turn.kind === "unsure" ||
  turn.kind === "wait" ||
  (turn.kind === "do" &&
    turn.steps.some(
      (step) =>
        usesScreen(step) ||
        (step.do === "open_page" &&
          !said.toLowerCase().includes(pageLabel(step.with.page).toLowerCase()))
    ))

/** Takes a request, typed or heard. */
export async function send(text: string, aloud = false): Promise<void> {
  const words = text.trim().slice(0, 1000)
  if (!words || !env) return
  if (talk) {
    if (hasSecret(words)) add({ who: "pika", text: SECRET })
    else say?.(words)
    return
  }
  if (!aloud) env.unlock()
  byVoice = aloud
  const mine = begin()
  const { waiting } = state
  const work = takeUp(waiting)
  set({ waiting: null, heard: "", phase: "thinking" })
  add({ who: "you", text: words })
  await env.see()
  if (stale(mine)) return
  let turn = respond(words, env.scene(), waiting)
  if (hangsOnPage(turn, words) && (await env.loaded())) {
    if (stale(mine)) return
    turn = respond(words, env.scene(), waiting)
  }
  await follow(turn, words, { mine, aloud, work })
}

/** Picks one of the answers Pika offered. */
export async function choose(option: Option): Promise<void> {
  if (!env) return
  if (talk) return send(option.label)
  byVoice = false
  const mine = begin()
  const { waiting } = state
  const work = takeUp(waiting)
  // It can also be a button of its own, under something Pika showed.
  const after =
    waiting?.for === "choice" && waiting.options.includes(option)
      ? waiting.after
      : undefined
  set({ waiting: null, phase: "thinking" })
  add({ who: "you", text: option.label })
  await perform(option.steps, { mine, aloud: false, agreed: true, after, work })
}

/** Listens for one request. `again`: by itself after an answer, where silence means that there is nothing more to say. */
export async function startListening(again = false): Promise<void> {
  if (!env) return
  const mine = begin()
  byVoice = true
  set({ phase: "opening", heard: "" })
  const hearing = env.listen(
    {
      links: env.links("listen"),
      language: env.settings.language,
      onFail: failing("listen"),
    },
    {
      onWords: (heard) => {
        if (!stale(mine)) set({ heard })
      },
      onPhase: (phase) => {
        if (!stale(mine)) set({ phase })
      },
    }
  )
  listening = hearing
  try {
    const words = await hearing.words
    if (stale(mine)) return
    listening = null
    if (words) return await send(words, true)
    set({ phase: "idle", heard: "" })
    if (!again) note("I didn't hear anything. Is the right microphone on?")
  } catch (error) {
    if (stale(mine)) return
    listening = null
    set({ phase: "idle", heard: "" })
    note(failureOf(error).message)
  }
}

/** The microphone button. */
export function toggleMic() {
  if (!env) return
  env.unlock()
  if (talk) return stopPika()
  // Enough said: use it.
  if (state.phase === "listening" && listening) return listening.finish()
  if (state.phase === "opening" || state.phase === "hearing") return stopPika()
  const [live] = env.settings.live.on ? env.links("live") : []
  if (live) void startLive(live)
  else void startListening()
}

/* A live conversation. */

/** Says something typed in a live conversation. */
let say: ((words: string) => void) | null = null

/** What was heard can come a moment after the AI has already acted on it. */
const HEARD_MS = 2_000
const GOODBYE_MS = 2_500
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function startLive(link: Link) {
  const mine = begin()
  const by = link.service.name
  set({ phase: "connecting", heard: "", waiting: null })
  const view = await env!.view()
  if (stale(mine)) return
  set({ live: true })
  const leaving = new AbortController()
  thinking = leaving

  /** What a yes does. With a question, it was the page that asked, and the yes is to that one only. */
  let pending: { step: Step; agreed?: string } | null = null
  /** The person's own words since Pika asked for a yes. Only those can be one. */
  let since = ""
  /** The screen as the AI last heard about it. */
  let told = view.screen
  const open: { you: number | null; pika: number | null } = {
    you: null,
    pika: null,
  }
  const append = (who: "you" | "pika", words: string, done: boolean) => {
    if (words) {
      const id = open[who]
      if (id === null)
        open[who] = add({
          who,
          text: words,
          by: who === "pika" ? by : undefined,
        })
      else
        set({
          entries: state.entries.map((entry) =>
            entry.id === id ? { ...entry, text: entry.text + words } : entry
          ),
        })
    }
    if (done) open[who] = null
  }

  const askFor = (
    next: NonNullable<typeof pending>,
    waiting: Waiting,
    until?: Promise<void>,
    /** The question without names that aren't for an AI. */
    plain?: string
  ) => {
    pending = next
    since = ""
    wait(waiting, undefined, until)
    void until?.then(() => {
      if (pending === next) pending = null
    })
    return `This needs their yes first. Ask them: ${plain ? `${plain} They can see on the screen which one it is.` : waiting.question}`
  }

  const carryOut = async (step: Step, agreed?: string) => {
    const { say, tell, waiting, asks, until, failed, guide, link, finds } =
      await env!.run(step, {
        live: true,
        signal: leaving.signal,
        agreed,
        reader: by,
        said: ownWords(),
        note: (text) => {
          if (!stale(mine)) note(text)
        },
      })
    if (stale(mine)) return ""
    // Steps and buttons are easier to follow on the screen than by ear.
    if (guide || link || finds)
      add({ who: "pika", text: say, guide, link, finds })
    if (finds) return tell ?? say
    if (asks) {
      const { question, yes, no } = asks
      const ask = askFor(
        { step: yes, agreed: question },
        waitingOn(asks),
        until,
        tell
      )
      const more =
        tell || say === question ? "" : ` It says: ${withoutEmails(say)}`
      const leave =
        no?.do === "press" ? ` If they say no, press "${no.with.name}".` : ""
      return `${ask}${more}${leave}`
    }
    if (waiting?.for === "choice")
      return `${say} It could be ${listed(waiting.options.map((option) => option.label))}. Ask which one, then do it with that exact name.`
    const seen =
      /^(look|press|open_step|open_site|open_product|search_web|go_back)$/.test(
        step.do
      ) ||
      (failed && isPageStep(step))
        ? env!.screen()
        : ""
    const news = seen !== told || step.do === "look" ? seen : ""
    if (news) told = news
    return [tell ?? withoutEmails(say), news && `On the screen now:\n${news}`]
      .filter(Boolean)
      .join("\n\n")
  }

  const onCall = async (name: string, input: unknown): Promise<string> => {
    if (name === "end_conversation") {
      setTimeout(() => {
        if (!stale(mine)) stopPika()
      }, GOODBYE_MS)
      return "The microphone turns off in a moment. Say goodbye."
    }
    if (name === "confirm") {
      if (!pending) return "Nothing is waiting for a yes."
      const until = Date.now() + HEARD_MS
      while (saysYes(since) === null && Date.now() < until) await pause(100)
      if (saysYes(since) !== true)
        return "They haven't clearly said yes. Ask them again, or tell them to press the Yes button. If they said no, leave it."
      const { step, agreed } = pending
      pending = null
      set({ waiting: null })
      return carryOut(step, agreed)
    }
    const asked = toStep(name, input)
    if (!asked)
      return "That can't be done, or one of its details isn't right. Ask them, or try it another way."
    const step = intoBlank(asked, env!.scene().canvas)
    if (!asksFirst(step)) return carryOut(step)
    const question = questionBefore([step])
    return askFor({ step }, { for: "yes", question, steps: [step] })
  }

  say = (words) => {
    since += ` ${words}`
    append("you", words, true)
    talk?.say(words)
  }
  talk = env!.talkLive(
    link,
    { view, language: env!.settings.language },
    {
      onPhase: (phase) => {
        if (!stale(mine)) set({ phase })
      },
      onHeard: (words, done) => {
        since += words
        append("you", words, done)
      },
      onSaid: (words, done) => append("pika", words, done),
      onCall,
      onEnd: (failure) => {
        if (stale(mine)) return
        talk = null
        begin()
        set({ live: false, phase: "idle", waiting: null })
        if (!failure) return
        if (!/^(quota|key|setup|busy)$/.test(failure.reason)) {
          note(failure.message)
          return
        }
        env!.onFail("live", link, failure)
        const goOn = env!.links("listen").length > 0
        note(
          `${failure.message}${goOn ? " Carrying on one request at a time." : ""}`
        )
        if (goOn) void startListening()
      },
    }
  )
}
