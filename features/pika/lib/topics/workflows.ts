/** Making a workflow from a name, a list of steps or a description, and saving, running and renaming the open one. */
import type { Step, StepSpec } from "../commands"
import { describeSpec, listed } from "../describe"
import { act, ask, GUESS, type Scene, type Understanding } from "../meaning"
import { AI_NODES, NODE_CHOICES } from "../names"
import { takeSchedule, takeWait } from "../phrases"
import {
  COMMA,
  matches,
  rawOf,
  takeOut,
  textOf,
  trimWords,
  type Word,
} from "../text"
import { bare, title } from "../words"
import { isTrigger, readSpecs, withTrigger } from "./steps"

/** Ways of saying what a step does, for "a workflow that checks my email and tells me on Slack". */
const DOING: [node: string, ...patterns: string[]][] = [
  [
    "GMAIL_TRIGGER",
    "(when|whenever|every time|each time) (i|we)? (get|receive|got) (a|an)? (new)? (email|mail|emails)",
    "(when|whenever|every time|each time) (a|an)? (new)? (email|mail) (arrives|comes in|comes|is received)",
  ],
  [
    "GMAIL_TRIGGER",
    "(checks|check|watches|watch|monitors|monitor|reads|read|looks at|look at) (my|the|our)? (new)? (inbox|email|emails|gmail|mail|mailbox)",
  ],
  [
    "GOOGLE_SHEETS_TRIGGER",
    "(when|whenever|every time|each time) (a|there is a|i add a|someone adds a)? (new)? row (is added|is new|to my sheet|appears)?",
  ],
  [
    "GOOGLE_FORM_TRIGGER",
    "(when|whenever|every time|each time) (someone|a person|a customer|somebody)? (fills|submits|answers|completes) (in|out)? (a|my|the)? (google)? form",
    "(when|whenever) (a|my|the)? (google)? form is (submitted|filled in|filled out|completed)",
  ],
  [
    "STRIPE_TRIGGER",
    "(when|whenever|every time|each time) (someone|a customer|somebody)? (pays|buys something|makes a payment)",
    "(when|whenever) (a|the)? (payment|stripe payment) (arrives|succeeds|is made|comes in)",
  ],
  [
    "GITHUB_TRIGGER",
    "(when|whenever|every time|each time) (someone|somebody|i)? (stars|pushes to|opens an issue on|opens a pull request on) (my|the|a)? (repo|repository|github)?",
  ],
  [
    "RSS_TRIGGER",
    "(when|whenever|every time|each time) (a|there is a)? (new)? (article|post|blog post) (is published|appears|comes out)",
  ],
  [
    "JOB_SCRAPER",
    "(finds|find|searches for|search for|looks for|look for|gets|get|scrapes|scrape|collects) (new|me|me new|the latest|latest|remote)? (jobs|job listings|job posts|openings)",
  ],
  [
    "RSS_READ",
    "(reads|read|gets|get|fetches|fetch|collects) (the|my|new|the latest|latest)? (news|articles|headlines|blog posts|feeds|feed)",
    "(of|from) (the|my|the latest|todays)? (news|headlines|rss feed)",
    "(the|my|todays|latest|the latest|the daily|daily) (news|headlines)",
  ],
  [
    "GEMINI",
    "(summarises|summarise|summarizes|summarize|rewrites|rewrite|translates|translate|classifies|classify|analyses|analyse|analyzes|analyze|writes|write)",
    "(uses|use|using|with) ai",
    "(a|the|send me a|write a)? (short)? summary",
  ],
  [
    "GMAIL_SEND",
    "(emails|email) (it|them|me|us|the results|the summary|someone|everyone)? (to me|to us)?",
    "(sends|send) (it|them|me|us|the results|the summary)? (an|a|by|as an|as|to my|via|the)? (email|emails|mail|inbox|gmail)",
  ],
  [
    "SMS_MESSAGE",
    "(texts|text) (it|me|us|them)",
    "(sends|send) (me|us|them)? (a|an)? (text message|sms|text)",
  ],
  ["DELAY", "(waits|wait|pauses|pause) (for)?"],
  [
    "APPROVAL",
    "(asks|ask|checks with|check with) (me|for)? (first|before sending|for approval|my approval|approval|to approve|for permission)",
    "(after|with|once) (my|i) (approval|approve)",
  ],
  ["IF_ELSE", "(only if|checks if|check if|checks whether|check whether)"],
  ["FOR_EACH", "(for each|for every) (one|item|row|job|email|person|of them)?"],
  [
    "APIFY",
    "(scrapes|scrape) (a|the|some|my)? (website|site|web page|websites|listings)",
  ],
]

/** What could start it, and what happens then. */
type Found = { starts: StepSpec[]; rest: StepSpec[] }

/** Finds the steps in a description, in the order they are mentioned. */
function stepsIn(words: Word[]): Found {
  /** `anyAi`: it said what an AI should do, and not which one. */
  const found: { at: number; spec: StepSpec; anyAi?: boolean }[] = []
  let left = words.map((word, index) => ({ ...word, index }))
  const positionOf = (taken: Word[]) =>
    (taken[0] as (Word & { index: number }) | undefined)?.index ?? 0

  // How often: "every morning at 8", "daily".
  const schedule = takeSchedule(left)
  if (schedule) {
    const rest = new Set(
      schedule.rest.map((word) => (word as (typeof left)[number]).index)
    )
    const taken = left.filter((word) => !rest.has(word.index))
    found.push({
      at: positionOf(taken),
      spec: { node: "SCHEDULE_TRIGGER", when: textOf(taken) },
    })
    left = left.filter((word) => rest.has(word.index))
  }

  for (const [node, ...patterns] of DOING) {
    for (let again = true; again; ) {
      const match = takeOut(left, ...patterns)
      again = Boolean(match) && node === "GMAIL_SEND"
      if (!match) continue
      const at = positionOf(match.taken)
      const spec: StepSpec = { node }
      left = match.rest as typeof left
      if (node === "DELAY") {
        const wait = takeWait(left)
        if (wait) {
          spec.wait = `${wait.value.amount} ${wait.value.unit}`
          left = wait.rest as typeof left
        }
      }
      if (!found.some((item) => item.spec.node === node))
        found.push({ at, spec, anyAi: node === "GEMINI" })
    }
  }

  // Then names said outright: "…to Slack", "…in Notion", longest first.
  for (let size = 4; size > 0; size--) {
    for (let start = 0; start + size <= left.length; start++) {
      const part = left.slice(start, start + size)
      const name = textOf(part)
      if (size === 1 && PLAIN_WORDS.has(name)) continue
      const choice = NODE_CHOICES.find((item) => item.names.includes(name))
      if (!choice) continue
      // "Uses ChatGPT to summarise" is one step.
      const same = AI_NODES.has(choice.id)
        ? found.findIndex((item) => item.anyAi)
        : -1
      if (same >= 0) found.splice(same, 1)
      if (!found.some((item) => item.spec.node === choice.id))
        found.push({ at: part[0].index, spec: { node: choice.id } })
      left = [...left.slice(0, start), ...left.slice(start + size)]
      start--
    }
  }

  const ordered = found.sort((a, b) => a.at - b.at).map((item) => item.spec)
  const rest = ordered.filter((spec) => !isTrigger(spec.node))
  // "A summary of the news" names the AI first, but there has to be news to summarise.
  for (let index = 0; index < rest.length - 1; index++)
    if (AI_NODES.has(rest[index].node) && SOURCES.has(rest[index + 1].node))
      rest.splice(index, 2, rest[index + 1], rest[index])
  return { starts: ordered.filter((spec) => isTrigger(spec.node)), rest }
}

/** The workflow that was described. It can only start in one way, so with two of them the person picks. */
function described({ starts, rest }: Found, name?: string): Understanding {
  const from = (start: StepSpec[]): Step => ({
    do: "create_workflow",
    with: {
      ...(name ? { name } : {}),
      steps: withTrigger([...start, ...rest]).slice(0, 12),
    },
  })
  if (starts.length < 2) return act(from(starts), GUESS)
  const then = rest.length ? `, then ${listed(rest.map(describeSpec))}` : ""
  return {
    kind: "choose",
    question: "A workflow can only start in one way. Which one is it?",
    options: starts.slice(0, 4).map((start) => ({
      label: `${describeSpec(start)}${then}`,
      steps: [from([start])],
    })),
    sure: GUESS,
  }
}

/** Steps that bring something in for the ones after them. */
const SOURCES = new Set([
  "JOB_SCRAPER",
  "RSS_READ",
  "APIFY",
  "HTTP_REQUEST",
  "HR_EMAIL_FINDER",
])

/** Names of nodes that are also everyday words: too weak on their own in a long sentence. */
const PLAIN_WORDS = new Set(
  "if api request function text form button review branch code script loop repeat wait pause sleep manual trigger event meeting meet payment jobs mail email feed picture document docs drive calendar variable variables condition delay ai".split(
    " "
  )
)

const KIND = "(workflow|automation|flow|pipeline)"

export function creating(words: Word[]): Understanding | null {
  const made = matches(
    words,
    `(create|make|build|start|add|setup|generate|design|open|new|give me|begin) (me|us)? (a|an|another|my|the)? (brand)? (new|blank|empty|simple|quick)? ${KIND} {rest}?`,
    `(a|an|another)? (new|blank|empty) ${KIND} {rest}?`,
    "automate {rest}",
    "(set)? (up)? (an)? automation {rest}"
  )
  if (made && !(textOf(words) === "open workflow")) {
    const opened = words[0].text === "open" || words[0].text === "start"
    // "open workflow invoices" and "start the workflow" are about one that exists.
    if (
      opened &&
      !words.some((word) => /^(new|blank|empty|another)$/.test(word.text))
    )
      return null
    return describeNew(made.rest ?? [], words[0].text === "automate")
  }

  // "Whenever I get an email, summarise it and send it to Telegram"
  if (/^(when|whenever|every|each|daily|weekly)$/.test(words[0].text)) {
    const found = stepsIn(words)
    if (found.starts.length + found.rest.length > 1) return described(found)
  }

  // "create an invoice workflow", "make a gmail workflow"
  const about = matches(
    words,
    `(create|make|build|setup|generate|design|new) (me|us)? (a|an|another|my|the)? (new)? {name} ${KIND} {rest}?`
  )
  if (about?.name && about.name.length <= 6) {
    const found = describeNew(about.rest ?? [], false)
    const name = title(about.name)
    if (found?.kind === "do" && found.steps[0].do === "create_workflow")
      return act({
        do: "create_workflow",
        with: { name, ...found.steps[0].with },
      })
    return act({ do: "create_workflow", with: { name } })
  }
  return null
}

/** What comes after "create a workflow": its name, its steps, or what it should do. */
function describeNew(words: Word[], automate: boolean): Understanding | null {
  let rest = trimWords(words, [COMMA])
  let name = ""

  const called = matches(
    rest,
    "(called|named|titled|by the name of|with the name|with name|with the title|name it|call it) {name} (with|using|containing|that has|which has|and add|and then add|then add) {rest}",
    "(called|named|titled|by the name of|with the name|with name|with the title|name it|call it) {name} (that|which|to) {rest}",
    "(called|named|titled|by the name of|with the name|with name|with the title|name it|call it) {name}"
  )
  if (called?.name) {
    name = title(called.name).slice(0, 80)
    rest = called.rest ?? []
  }
  // The name can come last too: "…with gmail, called Invoices".
  const last = name
    ? null
    : takeOut(rest, "(and)? (called|named|call it|name it) {name}")
  if (last) {
    const start = rest.findIndex((word) =>
      /^(called|named|call|name)$/.test(word.text)
    )
    const after = rest
      .slice(start)
      .filter((word) => !/^(called|named|call|name|it)$/.test(word.text))
    name = title(after).slice(0, 80)
    rest = trimWords(rest.slice(0, start), [], ["and"])
  }
  rest = trimWords(rest, [
    "with",
    "using",
    "containing",
    "that has",
    "which has",
    "for",
  ])

  const named = name ? { name } : {}
  if (!rest.length) {
    if (automate) return null
    return act({ do: "create_workflow", with: named })
  }

  const list = readSpecs(rest)
  if (list.specs.length && !list.missed.length && !list.between)
    return act({
      do: "create_workflow",
      with: { ...named, steps: withTrigger(list.specs).slice(0, 12) },
    })

  // A description: do what can be done, and let an AI do it better if there is one.
  const found = stepsIn(rest)
  const nothing = !found.starts.length && !found.rest.length
  // "A workflow for my newsletter": it is called that.
  const topic = matches(words, "for {name}")?.name
  if (nothing && !name && topic && topic.length <= 6)
    return act({
      do: "create_workflow",
      with: { name: title(bare(topic)).slice(0, 80) },
    })
  if (nothing) {
    if (automate || !name) return null
    return act({ do: "create_workflow", with: named }, GUESS)
  }
  return described(found, name)
}

const THIS = "(this|the|my|current|that)"

export function openWorkflow(
  words: Word[],
  { canvas, used }: Scene
): Understanding | null {
  if (
    matches(
      words,
      "save (it|this|that|everything|all|all of it)?",
      `save ${THIS}? (current)? (workflow|flow|automation|changes|work|progress|canvas)`,
      "save (all)? (my|the) changes"
    )
  )
    return act({ do: "save_workflow", with: {} })

  if (
    matches(
      words,
      "(run|execute|test|launch|fire) (it|this|that)?",
      `(run|execute|start|launch|trigger|test|fire) ${THIS}? (current|open)? (workflow|flow|automation)`,
      "(run|start|give) (it)? a (test run|test|run)"
    )
  )
    return act({ do: "run_workflow", with: {} })
  // "…and run it every day at 9" is about when, not now.
  const timed = matches(
    words,
    "(make|have|let) (it|this|this workflow|the workflow) (run|start) {when}",
    "(run|start|trigger|schedule|repeat) (it|this|that|this workflow|the workflow|my workflow)? {when}"
  )
  const when = timed?.when && takeSchedule(timed.when)
  if (when && !trimWords(when.rest, ["for"]).length)
    return act({
      do: "add_steps",
      with: {
        steps: [
          {
            node: "SCHEDULE_TRIGGER",
            when: textOf(trimWords(timed.when!, ["for"])),
          },
        ],
      },
    })

  const run = matches(
    words,
    `(run|execute|start|launch|trigger|test|fire) ${THIS}? (workflow|flow|automation) (called|named)? {name}`,
    `(run|execute|start|launch|trigger|test|fire) ${THIS}? {name} (workflow|flow|automation)`,
    "(run|execute) (the|my)? {name}"
  )
  if (run?.name)
    return act({
      do: "run_workflow",
      with: { name: rawOf(bare(run.name)).slice(0, 120) },
    })

  // Elsewhere "call it Logos" is about the folder that is being made.
  if (
    (!canvas || used) &&
    !/\b(workflow|flow|automation)\b/.test(textOf(words))
  )
    return null
  const rename = matches(
    words,
    `(rename|retitle) ${THIS}? (workflow|flow|automation|it)? (to|as|into) {name}`,
    `(rename|call|name|title) (it|this|this workflow|the workflow|my workflow|this flow) (to|as)? {name}`,
    `(change|set) (its|the|this) (workflow)? (name|title) to {name}`
  )
  if (rename?.name)
    return act({
      do: "rename_workflow",
      with: { name: title(rename.name).slice(0, 80) },
    })
  if (
    matches(words, `(rename|retitle) ${THIS}? (workflow|flow|automation|it)?`)
  )
    return ask("What should I call it?", {
      do: "rename_workflow",
      field: "name",
      with: {},
    })
  return null
}
