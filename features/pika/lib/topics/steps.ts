/** Steps on the canvas: "add a 10 minute delay, then Gmail", "connect the delay to Slack". */
import type { Step, StepSpec } from "../commands"
import { describeStep, listed, nodeLabel } from "../describe"
import {
  act,
  ask,
  GUESS,
  say,
  SURE,
  type Scene,
  type Understanding,
} from "../meaning"
import { NODE_CHOICES, pick, type Named } from "../names"
import { isWait, takeSchedule, takeWait } from "../phrases"
import {
  COMMA,
  matches,
  rawOf,
  splitList,
  takeOut,
  textOf,
  trimWords,
  type Word,
} from "../text"
import { bare } from "../words"

export const isTrigger = (type: string) => type.endsWith("_TRIGGER")

/** A workflow needs something to start it. */
export const withTrigger = (specs: StepSpec[]): StepSpec[] =>
  specs.some((spec) => isTrigger(spec.node))
    ? specs
    : [{ node: "MANUAL_TRIGGER" }, ...specs]

const STEP_WORDS = [
  "node",
  "nodes",
  "step",
  "steps",
  "block",
  "blocks",
  "module",
  "action",
  "integration",
  "message step",
]

type Specs = { specs: StepSpec[]; between?: Named[]; missed: Word[][] }

/** "a 10 minute delay, gmail and then slack" as steps, in order. */
export function readSpecs(words: Word[]): Specs {
  const found: Specs = { specs: [], missed: [] }
  const parts = splitList(
    words,
    "and then",
    "followed by",
    "after that",
    "then",
    "and",
    "plus",
    "with",
    COMMA
  )
  for (const part of parts) {
    const wait = takeWait(part)
    const when = wait ? null : takeSchedule(part)
    const rest = bare(wait?.rest ?? when?.rest ?? part, ...STEP_WORDS)
    const about = trimWords(
      rest,
      ["of", "for", "to", "that runs", "which runs"],
      ["of", "for", "that runs", "which runs"]
    )
    if (wait) {
      // "wait 10 minutes", "a 10 minute delay", or only "10 minutes".
      const match = about.length ? pick(about, NODE_CHOICES) : null
      if (
        !about.length ||
        (match && "item" in match && match.item.id === "DELAY")
      )
        found.specs.push({
          node: "DELAY",
          wait: `${wait.value.amount} ${wait.value.unit}`,
        })
      else found.missed.push(part)
      continue
    }
    if (when) {
      const match = about.length ? pick(about, NODE_CHOICES) : null
      const isSchedule =
        !about.length ||
        (match &&
          ("item" in match
            ? match.item.id === "SCHEDULE_TRIGGER"
            : match.between.some((item) => item.id === "SCHEDULE_TRIGGER")))
      if (isSchedule)
        found.specs.push({
          node: "SCHEDULE_TRIGGER",
          when: textOf(part.filter((word) => !when.rest.includes(word))),
        })
      else found.missed.push(part)
      continue
    }
    const match = pick(about, NODE_CHOICES)
    if (!match) found.missed.push(part)
    else if ("between" in match) found.between ??= match.between
    else found.specs.push({ node: match.item.id })
  }
  return found
}

/** What people call an outcome of an If/Else, a For each or an Approval. */
const BRANCHES = {
  true: "true|yes",
  false: "false|no|else",
  each: "each item|every item|each",
  done: "once complete|when done|completed|done|finished",
  approved: "approved|approve",
  rejected: "rejected|reject|declined",
} as const
type Branch = keyof typeof BRANCHES

function takeBranch(words: Word[]) {
  for (const [branch, names] of Object.entries(BRANCHES)) {
    const found = takeOut(
      words,
      `(the)? (${names}) (branch|path|output|side) (of|from)?`,
      `(the)? (${names}) (of|from)`
    )
    if (found && found.rest.length)
      return { branch: branch as Branch, rest: found.rest }
  }
  return { branch: undefined, rest: words }
}

/** Steps already on the canvas, by name. */
const onCanvas = (scene: Scene, words: Word[]) => {
  const types = new Set(scene.canvas?.map((node) => node.type))
  const match = pick(
    bare(words, ...STEP_WORDS),
    NODE_CHOICES.filter((choice) => types.has(choice.id))
  )
  if (!match) return null
  return "item" in match ? match.item : match.between[0]
}

export function steps(said: Word[], scene: Scene): Understanding | null {
  // "Add Telegram and connect it to the delay" is Telegram after the delay.
  const joined = matches(
    said,
    "(add|insert|put) {what} (and)? (connect|attach|link|hook) it (to|with|after) {to}"
  )
  const words = joined?.what
    ? [said[0], ...joined.what, { raw: "after", text: "after" }, ...joined.to!]
    : said
  // "Wait 10 minutes", said while building.
  const pause = matches(words, "(wait|pause|delay|sleep) (for)? {time}")
  if (scene.canvas && pause?.time && isWait(pause.time))
    return act({
      do: "add_steps",
      with: { steps: [{ node: "DELAY", wait: textOf(pause.time) }] },
    })

  // "Add Gmail to my invoice workflow" opens that one first.
  const elsewhere = matches(
    words,
    "(add|insert|put|include|append) {what} (to|in|into|on) (the|my)? {name} (workflow|flow|automation)"
  )
  if (
    elsewhere?.what &&
    elsewhere.name &&
    !/^(this|the|my|current|open|end of|end of the|end of this)$/.test(
      textOf(elsewhere.name)
    )
  ) {
    const { specs, missed, between } = readSpecs(elsewhere.what)
    if (specs.length && !missed.length && !between)
      return {
        kind: "do",
        steps: [
          {
            do: "open_workflow",
            with: { name: rawOf(elsewhere.name).slice(0, 120) },
          },
          { do: "add_steps", with: { steps: specs } },
        ],
        sure: SURE,
      }
  }

  const asked = matches(
    words,
    "(add|insert|put|drop|place|include|append|attach) {what} (to it|in here|here|there|in there|to this|on here|in it)",
    "(add|insert|put|drop|place|include|append|attach|create|make|use|give me) {what} (to|on|in|into|onto|at) (the|this|my)? (end of|end of the)? (canvas|workflow|flow|editor|board|end)",
    "(add|insert|put|drop|place|include|append|attach|create|make|use|give me|new) {what}"
  )
  if (asked?.what) {
    let what = asked.what
    let place: { after?: string; before?: string } = {}
    const between = takeOut(what, "between {a} and {b}")
    // The last "after" or "before" says where; what comes before it is what to add.
    const at = what.findLastIndex((word) =>
      /^(after|following|behind|before)$/.test(word.text)
    )
    if (between?.slots.b) {
      const end = what.findIndex((word) => word.text === "between")
      const { a, b } = matches(what.slice(end), "between {a} and {b}") ?? {}
      const first = a && onCanvas(scene, a)
      const second = b && onCanvas(scene, b)
      place = {
        ...(first ? { after: first.label } : {}),
        ...(second ? { before: second.label } : {}),
      }
      what = what.slice(0, end)
    } else if (at > 0 && what[at + 1] && what[at + 1].text !== "that") {
      const target = onCanvas(scene, what.slice(at + 1))
      if (scene.canvas && !target) {
        return say(
          `There is no ${rawOf(bare(what.slice(at + 1), ...STEP_WORDS))} step on this canvas.`
        )
      }
      if (target)
        place =
          what[at].text === "before"
            ? { before: target.label }
            : { after: target.label }
      what = what.slice(0, at)
    }

    if (!bare(what, ...STEP_WORDS).length) {
      // "add a node"
      return what.some((word) => STEP_WORDS.includes(word.text))
        ? ask("Which node should I add?", {
            do: "add_steps",
            field: "steps",
            with: place,
          })
        : null
    }

    const { specs, between: several, missed } = readSpecs(what)
    if (!specs.length && !several) return null
    if (several && !specs.length && !missed.length)
      return inScene(
        scene,
        several.map((item) => [{ node: item.id }]),
        place
      )
    if (missed.length || several) {
      const unknown = missed.length
        ? listed(missed.map((part) => rawOf(bare(part, ...STEP_WORDS))))
        : listed(several!.map((item) => item.label))
      return {
        kind: "choose",
        question: `I'm not sure what you mean by ${unknown}. Add only the rest?`,
        options: [
          {
            label: describeStep({ do: "add_steps", with: { steps: specs } }),
            steps: [{ do: "add_steps", with: { steps: specs, ...place } }],
          },
        ],
        sure: GUESS,
      }
    }
    return inScene(scene, [specs], place)
  }

  const link = matches(
    words,
    "(connect|link|join|wire|attach|hook|tie|hook up|link up) {from} (to|with|into|and) {to}",
    "(draw|make|add) a (line|connection|link) from {from} to {to}"
  )
  if (link?.from && link.to && scene.canvas) {
    const { branch, rest } = takeBranch(link.from)
    const from = onCanvas(scene, rest)
    const to = onCanvas(scene, link.to)
    if (from && to)
      return act({
        do: "connect_steps",
        with: {
          from: from.label,
          to: to.label,
          ...(branch ? { branch } : {}),
        },
      })
    const missing = from ? link.to : rest
    if (from || to)
      return say(
        `There is no ${rawOf(bare(missing, ...STEP_WORDS))} step on this canvas.`,
        GUESS
      )
  }
  return null
}

/** Adding steps needs an open workflow; anywhere else Pika offers to start one with them. */
export function inScene(
  scene: Scene,
  sets: StepSpec[][],
  place: { after?: string; before?: string }
): Understanding {
  const names = sets.map((specs) =>
    listed(specs.map((spec) => nodeLabel(spec.node)))
  )
  if (scene.canvas) {
    return sets.length === 1
      ? act({ do: "add_steps", with: { steps: sets[0], ...place } })
      : {
          kind: "choose",
          question: "Which one should I add?",
          options: sets.map((specs, index) => ({
            label: names[index],
            steps: [{ do: "add_steps", with: { steps: specs, ...place } }],
          })),
          sure: SURE,
        }
  }
  return {
    kind: "choose",
    question:
      sets.length === 1
        ? "No workflow is open. Start a new one with that?"
        : "No workflow is open. Start a new one with which?",
    options: [
      ...sets.map((specs, index) => ({
        label: `New workflow with ${names[index]}`,
        steps: [
          {
            do: "create_workflow",
            with: { steps: withTrigger(specs) },
          } as Step,
        ],
      })),
      {
        label: "Open my workflows",
        steps: [{ do: "open_page", with: { page: "/workflows" } } as Step],
      },
    ],
    sure: SURE,
  }
}
