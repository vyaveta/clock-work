/** Learning plans: "start learning Python, 5 hours a week, as a beginner". */
import type { Step } from "../commands"
import { act, ask, type Scene, type Understanding } from "../meaning"
import { takeDate, takeWeeklyHours } from "../phrases"
import {
  matches,
  rawOf,
  readWords,
  takeOut,
  textOf,
  trimWords,
  type Word,
} from "../text"
import { bare, title } from "../words"
import { languageIn } from "./languages"

const LEVEL_WORDS: [
  level: "beginner" | "intermediate" | "advanced",
  pattern: string,
][] = [
  [
    "beginner",
    "(as|for|at)? (a|an|the)? (complete|total|absolute)? (beginner|beginners|newbie|novice) (level)?",
  ],
  [
    "beginner",
    "from (scratch|zero|the basics|the start|the beginning|nothing)",
  ],
  ["intermediate", "(as|for|at)? (a|an|the)? intermediate (level|learner)?"],
  [
    "intermediate",
    "(and|but)? (i)? (already|kind of)? (know|have) (some|the|a few)? (basics|experience)",
  ],
  ["advanced", "(as|for|at)? (a|an|the)? (advanced|expert) (level|learner)?"],
]
const DEPTH_WORDS: [
  depth: "overview" | "standard" | "deep",
  pattern: string,
][] = [
  [
    "overview",
    "(with|as|just|only)? (a|an)? (quick|brief|short|rough)? (overview|crash course) (of|on|in)?",
  ],
  ["deep", "in (depth|detail|full depth|great detail)"],
  ["deep", "(a|with a)? (deep dive|thorough course) (into|on|in)?"],
  ["deep", "(deeply|thoroughly)"],
]

/** "python, 5 hours a week as a beginner, by june, so I can get a job" as the form's fields. */
export function readPlan(words: Word[], today: string) {
  const plan: Extract<Step, { do: "start_learning" }>["with"] = { subject: "" }
  let rest = words

  const goal = takeOut(
    rest,
    "(so that i can|so i can|so that|because i want to|because i need to|because|in order to|my goal is to|my goal is|and my goal is to) {goal}"
  )
  if (goal) {
    const start = rest.length - goal.rest.length - goal.taken.length
    const from = rest.indexOf(goal.taken[0], Math.max(0, start))
    const lead = goal.taken.length - (goal.slots.goal?.length ?? 0)
    plan.goal = title(rest.slice(from + lead)).slice(0, 500)
    rest = rest.slice(0, from)
  }

  const hours = takeWeeklyHours(rest)
  if (hours) {
    plan.hoursPerWeek = hours.value
    rest = hours.rest
  }
  const date = takeDate(rest, today)
  if (date) {
    plan.finishBy = date.value
    rest = date.rest
  }
  for (const [level, pattern] of LEVEL_WORDS) {
    const found = plan.level ? null : takeOut(rest, pattern)
    if (!found) continue
    plan.level = level
    rest = found.rest
  }
  for (const [depth, pattern] of DEPTH_WORDS) {
    const found = plan.depth ? null : takeOut(rest, pattern)
    if (!found) continue
    plan.depth = depth
    rest = found.rest
  }

  const lead = [
    "for",
    "on",
    "about",
    "to learn about",
    "to learn",
    "to study",
    "to master",
    "in",
    "called",
    "of",
    "the",
    "a",
    "an",
    "some",
    "to",
    "me",
    "and",
    "with",
  ]
  const tail = [
    "and",
    "for",
    "with",
    "course",
    "plan",
    "roadmap",
    "campaign",
    "properly",
    "fast",
    "a",
    "an",
    "the",
    "at",
    "in",
    "to",
    "of",
    "every",
  ]
  plan.subject = title(trimWords(rest, lead, tail)).slice(0, 200)
  return plan
}

export const WHAT_TO_LEARN = "What do you want to learn?"
const PLAN =
  "(campaign|campaigns|plan|plans|roadmap|roadmaps|course|path|program|journey)"

export function learning(words: Word[], scene: Scene): Understanding | null {
  const open = matches(
    words,
    `(open|show|show me|go to|see) (me)? (my|the) {name} (learning|study)? (plan|course|roadmap)`,
    `(continue|resume|carry on with|go on with|get back to|pick up) (my|the)? {name} (learning|study)? (plan|course|roadmap|campaign|lessons)`,
    "(continue|resume|carry on|keep|go back to) (learning|studying) {name}",
    `(open|show|show me|go to|see|continue|resume) (me)? (my|the) (learning|study)? (plan|course|roadmap|campaign) (for|on|about|called|named|to learn) (learning)? {name}`
  )
  if (
    open?.name &&
    !/^(learning|study|new|pro|(for )?(today|tomorrow|this week|the week|now))$/.test(
      textOf(open.name)
    )
  )
    return act({
      do: "open_learning_plan",
      with: { name: rawOf(bare(open.name)).slice(0, 120) },
    })

  const start = matches(
    words,
    `(start|create|make|begin|build|setup|add|plan|new|do|give me|generate|prepare|launch|open) (me)? (a|an|another|my|the)? (new)? (learning|study) ${PLAN} {rest}?`,
    `(a|an|another)? new (learning|study) ${PLAN} {rest}?`,
    "(start|create|make|begin|build|setup|give me|generate|prepare|new) (me)? (a|an|another|my|the)? (new)? (roadmap|course|curriculum|syllabus|study schedule) {rest}?",
    "(start|begin|want to start) (learning|studying) {rest}?",
    "(start|create|make|begin|build|setup|give me|new) (a|an|my|the|another)? (new)? {rest} (course|roadmap|curriculum|learning plan|study plan|learning campaign)",
    "(learn|study|master|teach me|train me in|get better at|get good at|become good at|improve my|improve at|learn about|teach me about|teach me how to) {rest}",
    "(learn something new|learn something|learn|teach me something|teach me|study)"
  )
  if (!start) return null
  // "open my learning plans" is the page, not a new plan.
  if (
    words[0].text === "open" &&
    !words.some((word) => word.text === "new" || word.text === "another")
  )
    return null
  if (matches(words, "study (music|beats|mode)")) return null

  const plan = start.rest ? readPlan(start.rest, scene.today) : { subject: "" }
  if (
    !plan.subject ||
    /^(something|something new|anything)$/i.test(plan.subject)
  ) {
    const known: Partial<typeof plan> = { ...plan }
    delete known.subject
    return ask(WHAT_TO_LEARN, {
      do: "start_learning",
      field: "subject",
      with: known,
    })
  }
  // A language has a place of its own, unless they say how a plan should be, or that it is a plan they want.
  const language = languageIn(readWords(plan.subject))
  if (
    language &&
    !(plan.hoursPerWeek || plan.finishBy || plan.goal || plan.depth) &&
    !matches(words, `{x}? ${PLAN} {y}?`)
  )
    return act({ do: "open_language", with: { name: language } })
  return act({ do: "start_learning", with: plan })
}
