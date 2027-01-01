/**
 * Pika's built-in brain: turns what someone typed or said into steps, without an AI. It knows the phrasings below and
 * the names in names.ts, forgives typos, and asks when something is missing or could be more than one thing. When it
 * isn't sure it says so, and an AI the person has connected can take over.
 */
import { CARE_ANSWER, needsCare } from "@/features/quests/lib/care"
import type { Step } from "./commands"
import {
  act,
  ask,
  GUESS,
  say,
  SURE,
  type Scene,
  type Understanding,
  type Wanted,
} from "./meaning"
import { CLEAR, CREDENTIAL_CHOICES, pick } from "./names"
import { matches, rawOf, readWords, trimWords, type Word } from "./text"
import { credentials } from "./topics/credentials"
import { codebases, codeGuide } from "./topics/codebases"
import { canPika, files, guides } from "./topics/files"
import { languages } from "./topics/languages"
import { learning, readPlan, WHAT_TO_LEARN } from "./topics/learning"
import { music, theme } from "./topics/music"
import { pages, questions, search } from "./topics/pages"
import { money } from "./topics/money"
import { questGuide, quests, wish } from "./topics/quests"
import {
  foldable,
  inSettings,
  onPage,
  onScreen,
  pageAsWhole,
  stepSettings,
  ticking,
  toEveryone,
} from "./topics/screen"
import {
  inScene,
  isTrigger,
  readSpecs,
  steps,
  withTrigger,
} from "./topics/steps"
import { shopping, shopsIn, sites } from "./topics/sites"
import { refusals, talk } from "./topics/talk"
import { creating, openWorkflow } from "./topics/workflows"
import {
  BACK,
  bare,
  correct,
  FRONT,
  MORE_VERBS,
  PAGE_VERBS,
  title,
  VERBS,
} from "./words"

/** "Open the Delay settings, set the unit to hours and save": the button of that window, not the workflow. */
const saveIt = (words: Word[]) =>
  matches(
    words,
    "(save|apply) (it|this|that|them|everything|changes|the changes|my changes)?"
  )
    ? act({ do: "press", with: { name: "save" } })
    : null

function one(words: Word[], scene: Scene): Understanding {
  if (!words.length) return { kind: "unknown" }
  // Nothing behind a window can be used, so what is in it comes first.
  const inWindow = Boolean(scene.screen?.().over)
  return (
    // "Cancel" is a button of the window, when Pika has nothing to stop.
    (inWindow && matches(words, "cancel")
      ? onScreen(words, scene, true)
      : null) ??
    talk(words) ??
    sites(words, scene) ??
    (scene.used ? saveIt(words) : null) ??
    ticking(words, scene) ??
    foldable(words, scene) ??
    // With a canvas open, "save" and "put a delay in here" are about that. On a website, a name is enough.
    (inWindow || !scene.canvas
      ? onScreen(words, scene, inWindow || Boolean(scene.site))
      : null) ??
    money(words) ??
    quests(words, scene) ??
    refusals(words) ??
    theme(words) ??
    languages(words) ??
    codeGuide(words) ??
    codebases(words, scene) ??
    guides(words, scene) ??
    files(words, scene) ??
    questions(words) ??
    pageAsWhole(words) ??
    toEveryone(words, scene) ??
    learning(words, scene) ??
    creating(words) ??
    inSettings(words, scene) ??
    openWorkflow(words, scene) ??
    // With a canvas open, "connect the delay to telegram" is about its steps.
    (scene.canvas && /^(connect|link)$/.test(words[0].text)
      ? steps(words, scene)
      : null) ??
    stepSettings(words, scene) ??
    credentials(words) ??
    music(words) ??
    steps(words, scene) ??
    search(words, scene) ??
    onScreen(words, scene, true) ??
    pages(words, scene) ??
    onPage(words, scene) ?? { kind: "unknown" }
  )
}

const JOINS = /^(and|then|,|also|after that|plus)$/

/** Splits before every "and" or "then" that `starts` a request of its own. */
function split(words: Word[], starts: (word: Word) => boolean): Word[][] {
  const parts: Word[][] = [[]]
  for (let index = 0; index < words.length; index++) {
    let next = index
    while (JOINS.test(words[next]?.text ?? "")) next++
    if (next > index && index > 0 && words[next] && starts(words[next])) {
      parts.push([words[next]])
      index = next
    } else parts.at(-1)!.push(words[index])
  }
  return parts
    .map((part) => trimWords(part, FRONT, BACK))
    .filter((part) => part.length)
}

const isVerb = new Set([...VERBS.split(" "), ...PAGE_VERBS.split(" ")])
/** After "learn how to…" most verbs belong to the subject: "…build and run Docker images". */
const MOVES_ON = new Set("open play go show take turn switch pause".split(" "))
/** On a page more words can start the next thing to do. In "make a workflow that…" they are what its steps do. */
const ON_A_PAGE = new Set([...isVerb, ...MORE_VERBS.split(" ")])
const USES_A_PAGE = new Set([
  ...PAGE_VERBS.split(" "),
  ...MORE_VERBS.split(" "),
  ..."open go show take switch turn".split(" "),
])

function startsNext(first: string) {
  if (/^(learn|study|teach)$/.test(first)) return MOVES_ON
  return USES_A_PAGE.has(first) ? ON_A_PAGE : isVerb
}

/** "open credentials and play lofi" is two requests; "add a delay and gmail" is one. */
function clauses(words: Word[]) {
  const starts = startsNext(words[0].text)
  return split(words, (word) => starts.has(word.text))
}

/** Using the app the way they do. Whether there is such a thing on the page, shows when it is tried. */
const byHand = ({ do: what }: Step) =>
  /^(press|fill_in|open_page|open_site|look)$/.test(what)

/** Steps that belong together become one: a new workflow takes in the steps added to it right after. */
function merge(steps: Step[]): Step[] {
  const merged: Step[] = []
  for (const step of steps) {
    const last = merged.at(-1)
    if (step.do === "add_steps" && !step.with.after && !step.with.before) {
      if (last?.do === "create_workflow") {
        const both = [...(last.with.steps ?? []), ...step.with.steps]
        // "…and run it every day" names what starts it last.
        const all = [
          ...both.filter((spec) => isTrigger(spec.node)).slice(-1),
          ...both.filter((spec) => !isTrigger(spec.node)),
        ]
        merged[merged.length - 1] = {
          do: "create_workflow",
          with: { ...last.with, steps: withTrigger(all).slice(0, 12) },
        }
        continue
      }
      if (last?.do === "add_steps") {
        merged[merged.length - 1] = {
          do: "add_steps",
          with: {
            ...last.with,
            steps: [...last.with.steps, ...step.with.steps].slice(0, 12),
          },
        }
        continue
      }
    }
    merged.push(step)
  }
  return merged
}

/** Several requests in one breath, if each of them is clear. */
function several(parts: Word[][], scene: Scene): Understanding | null {
  if (parts.length < 2) return null
  const done: Step[] = []
  let sure = SURE
  // A step added right after "create a workflow" goes into that workflow, wherever we are now.
  let there = scene
  for (const [index, part] of parts.entries()) {
    const meant = one(part, there)
    if (!("sure" in meant)) return null
    if (meant.sure < CLEAR) {
      if (meant.kind !== "do" || !meant.steps.every(byHand)) return null
      sure = GUESS
    }
    if (meant.kind !== "do") {
      const last = index === parts.length - 1
      return last && meant.kind !== "say"
        ? { ...meant, first: merge(done) }
        : null
    }
    done.push(...meant.steps)
    if (meant.steps.some((step) => /^(create|open)_workflow$/.test(step.do)))
      there = { ...there, canvas: scene.canvas ?? [] }
    // Another page or a window may be open then, and what is on it isn't known yet.
    if (meant.steps.some((step) => step.do !== "fill_in"))
      there = { ...there, screen: undefined }
    if (meant.steps.some(({ do: what }) => /^(press|open_step)$/.test(what)))
      there = { ...there, used: true }
    const opens = meant.steps.findLast((step) => step.do === "open_page")
    if (opens)
      there = { ...there, path: opens.with.page, used: false, site: false }
    if (meant.steps.some((step) => step.do === "open_site"))
      there = { ...there, canvas: null, site: true }
  }
  return { kind: "do", steps: merge(done), sure }
}

/** What someone means, as far as Pika can tell by itself. */
export function understand(sentence: string, scene: Scene): Understanding {
  const all = correct(sentence)
  // Its own name is dropped from the end of a request, except from this one.
  if (matches(all, "{x}? (open|show|show me|go to|take me to|configure) pika"))
    return act({ do: "open_page", with: { page: "/pika" } })
  const words = trimWords(all, FRONT, BACK)
  if (!words.length) {
    // "Thank you, Pika" and "Hey Pika", with nothing more.
    if (all.some((word) => /^thanks?$/.test(word.text)))
      return say("You're welcome.")
    return all.some((word) => word.text === "pika")
      ? say("I'm listening.")
      : { kind: "unknown" }
  }

  // What to say to someone in danger comes before anything the app can do.
  if (needsCare(sentence)) return say(CARE_ANSWER)
  const steps =
    canPika(all) ??
    money(words, all) ??
    questGuide(words) ??
    codeGuide(all) ??
    guides(words, scene) ??
    ticking(words, scene) ??
    // What someone has to do can have any word in it: "remind me to take the bins out and open a window".
    quests(words, scene, all) ??
    shopping(words, scene)
  if (steps) return steps
  const how = matches(
    words,
    "(how do i|how can i|how to|how do you|where do i|where can i) {ask}"
  )
  if (how?.ask) {
    // Doing it shows how, but an AI may explain it better. The form for a key comes with its own steps.
    const meant = one(how.ask, scene)
    const explained =
      meant.kind === "do" && meant.steps[0].do === "add_credential"
    return "sure" in meant && !explained
      ? { ...meant, sure: Math.min(meant.sure, GUESS) }
      : meant
  }

  // A button can be called "Save and send".
  const parts = clauses(words)
  const button = parts.length > 1 ? onScreen(words, scene, false) : null
  const isButton = button?.kind === "do" && button.steps[0].do === "press"
  const meant = (isButton ? button : several(parts, scene)) ?? one(words, scene)
  if ("sure" in meant && meant.sure >= CLEAR) return meant
  // "Open settings then dark mode": no verb to split at, but both halves are clear.
  const both = several(
    split(words, () => true),
    scene
  )
  return both ?? (meant.kind === "unknown" ? wish(all, scene) : null) ?? meant
}

/** Puts an answer into the step that was waiting for it. */
export function fill(
  wanted: Wanted,
  sentence: string,
  scene: Scene
): Understanding {
  const words = trimWords(correct(sentence), FRONT, BACK)
  const again = (question: string) => ask(question, wanted)

  if (wanted.field === "subject") {
    const plan = readPlan(
      trimWords(words, [
        "learn about",
        "learn",
        "study",
        "teach me",
        "about",
        "its",
        "it is",
      ]),
      scene.today
    )
    return plan.subject
      ? act({
          do: "start_learning",
          with: { ...wanted.with, ...plan },
        })
      : again(WHAT_TO_LEARN)
  }
  if (wanted.field === "sites") {
    const sites = shopsIn(
      rawOf(trimWords(words, ["on", "in", "at", "look on", "look in", "try"]))
    )
    return sites
      ? act({ do: "find_products", with: { ...wanted.with, sites } } as Step)
      : again(
          "I need the web address of a shop, such as decathlon.in. Which one shall I look in?"
        )
  }
  if (wanted.field === "steps") {
    const { specs, between, missed } = readSpecs(words)
    const place = wanted.with as { after?: string; before?: string }
    if (between && !specs.length)
      return inScene(
        scene,
        between.map((item) => [{ node: item.id }]),
        place
      )
    return specs.length && !missed.length
      ? inScene(scene, [specs], place)
      : again(
          "I don't have a node called that. Try a name such as Gmail, Delay or Slack."
        )
  }
  if (wanted.field === "service") {
    const match = pick(
      bare(words, "key", "token", "account", "api"),
      CREDENTIAL_CHOICES
    )
    if (match && "item" in match)
      return act({ do: "add_credential", with: { service: match.item.id } })
    return act({ do: "open_page", with: { page: "/credentials" } })
  }
  const text = rawOf(
    trimWords(readWords(sentence), [
      "call it",
      "name it",
      "for",
      "its",
      "it is",
    ])
  )
  if (!text) return { kind: "unknown" }
  return act({
    do: wanted.do,
    with: {
      ...wanted.with,
      [wanted.field]:
        wanted.field === "name" ? title(readWords(text)) : text.slice(0, 120),
    },
  } as Step)
}
