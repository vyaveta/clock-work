/**
 * Everything Pika can do, in one list. The built-in matcher (understand.ts), an AI (prompt.ts) and a live conversation
 * all choose from it, and only what is here can happen: whatever they ask for is checked against these shapes first.
 */
import z from "zod"
import { GUIDES, type GuideId } from "./guides"
import {
  CREDENTIAL_CHOICES,
  NODE_CHOICES,
  PAGES,
  STATION_CHOICES,
} from "./names"

const ids = (choices: { id: string }[]) =>
  choices.map((choice) => choice.id) as [string, ...string[]]

const text = (max: number) => z.string().trim().min(1).max(max)

/** A step to put on the canvas. How long and how often are said in words, and read by phrases.ts. */
const step = z.object({
  node: z.enum(ids(NODE_CHOICES)),
  wait: z
    .string()
    .max(60)
    .optional()
    .describe('Only for DELAY: how long to wait, such as "10 minutes"'),
  when: z
    .string()
    .max(120)
    .optional()
    .describe(
      'Only for SCHEDULE_TRIGGER: when to run, such as "every weekday at 9:00"'
    ),
})
export type StepSpec = z.infer<typeof step>

const steps = z.array(step).min(1).max(12)

type Command = {
  /** For an AI: what it does and when to use it. */
  about: string
  input: z.ZodObject
  /** What to say to get it, shown as examples. */
  examples: string[]
  /** It changes saved data or starts something, so the person is always asked first. */
  asksFirst?: boolean
}

const define = <T extends Record<string, Command>>(commands: T) => commands

export const COMMANDS = define({
  open_page: {
    about: "Open a page of the app.",
    input: z.object({ page: z.enum(ids(PAGES)) }),
    examples: ["Open credentials", "Take me to my runs"],
  },
  open_workflow: {
    about:
      "Open a saved workflow in the editor by its name. Leave the name out for the one edited last.",
    input: z.object({ name: text(120).optional() }),
    examples: ["Open my invoice workflow", "Open my last workflow"],
  },
  create_workflow: {
    about:
      "Create a workflow, with a name and with its steps in the order they run. Start the steps with a trigger. Use this, not add_steps, when the person describes something new to automate, unless the open workflow has no steps yet.",
    input: z.object({ name: text(80).optional(), steps: steps.optional() }),
    examples: [
      "Create a workflow called Daily jobs with a schedule, job search and Gmail",
      "New workflow",
    ],
  },
  rename_workflow: {
    about: "Rename the workflow that is open.",
    input: z.object({ name: text(80) }),
    examples: ["Rename this workflow to Invoices"],
    asksFirst: true,
  },
  add_steps: {
    about:
      "Add one or more steps to the open workflow, connected in the order given. `after` or `before` names a step already on the canvas, or both to go between two; leave them out to add at the end.",
    input: z.object({
      steps,
      after: text(80).optional(),
      before: text(80).optional(),
    }),
    examples: [
      "Add a 10 minute delay, then Gmail",
      "Add Slack after the delay",
    ],
  },
  connect_steps: {
    about:
      "Connect two steps on the canvas. `branch` picks an output of an If/Else (true, false), For each (each, done) or Approval (approved, rejected).",
    input: z.object({
      from: text(80),
      to: text(80),
      branch: z
        .enum(["true", "false", "each", "done", "approved", "rejected"])
        .optional(),
    }),
    examples: ["Connect the delay to Gmail"],
  },
  save_workflow: {
    about: "Save the workflow that is open.",
    input: z.object({}),
    examples: ["Save this workflow"],
    asksFirst: true,
  },
  run_workflow: {
    about: "Run a workflow now. Leave the name out for the one that is open.",
    input: z.object({ name: text(120).optional() }),
    examples: ["Run this workflow"],
    asksFirst: true,
  },
  look: {
    about:
      "See what is on the screen now, to go on from there. Put it last whenever there is more to do.",
    input: z.object({}),
    examples: ["What can I do on this page?"],
  },
  press: {
    about:
      "Press a button, link, tab, menu or menu item that is on the screen, by its name.",
    input: z.object({ name: text(160) }),
    examples: ["Press New folder", "Click the Send button"],
  },
  fill_in: {
    about:
      'Fill in what is on the screen: put text in a field (it replaces what was there), choose from a list, or turn a switch or tick box "on" or "off". `field` is its name. For "only this one" of several tick boxes, turn that one on and then each of the others off.',
    input: z.object({ field: text(160), text: z.string().trim().max(4000) }),
    examples: ["Type Weekly news in the title", "Turn on snap to grid"],
  },
  read_page: {
    about:
      "Read the text of the page that is open, or with `field` what is typed in that field, to answer a question about it or to improve it. They are asked first.",
    input: z.object({ field: text(160).optional() }),
    examples: ["Read this page to me"],
  },
  scroll: {
    about: "Scroll the page.",
    input: z.object({ to: z.enum(["down", "up", "top", "bottom"]) }),
    examples: ["Scroll down"],
  },
  open_site: {
    about:
      'Go to another website in the live browser, by its web `address`: also for "change the URL" and "try Adidas". Then press, fill_in, scroll, look, read_page and go_back are for that website. To search inside the one that is open: fill_in its search field, then press "enter".',
    input: z.object({ address: text(2000) }),
    examples: ["Open decathlon.in", "Go to en.wikipedia.org"],
  },
  search_web: {
    about:
      'Search the whole web, as in the browser\'s address bar. For "search it on Google", "google it", "search in the URL bar", or when no website is known. It leaves the website that is open. `engine`: only if they named one.',
    input: z.object({
      words: text(200),
      engine: z.enum(["google", "bing", "duckduckgo"]).optional(),
    }),
    examples: ["Search the web for football boots"],
  },
  find_products: {
    about:
      'Find or compare things to buy: searches shops in the live browser and gives you what fits. `what`: only what the thing is, in the few words a shop would have in its name. `choices`: whatever is picked on the product\'s own page after finding it, each as they said it. Which is which depends on the thing, so think of how shops sell it. `sites`: up to three they named, else well-known ones that sell it in their country; leave it out for the shop that is open. `under`, `over`: price limits, such as "₹5,000".',
    input: z.object({
      what: text(120),
      choices: z.array(text(60)).max(6).optional(),
      sites: z.array(text(200)).min(1).max(3).optional(),
      under: text(40).optional(),
      over: text(40).optional(),
      cheapest: z.boolean().optional(),
    }),
    examples: [
      "Find a football shirt under ₹1,000 on decathlon.in",
      "Compare yoga mats on amazon.in and decathlon.in",
    ],
  },
  show_products: {
    about:
      "Show the best one to five that find_products found. `why`: a few words on why it fits, or what to check. Leave out what they didn't ask for.",
    input: z.object({
      picks: z
        .array(
          z.object({
            number: z.number().int().min(1),
            why: z.string().trim().max(160).optional(),
          })
        )
        .min(1)
        .max(10),
    }),
    examples: [],
  },
  open_product: {
    about:
      "Open one that find_products found, and make their choices there. To check what its name doesn't say, open it and look: two at most.",
    input: z.object({ number: z.number().int().min(1) }),
    examples: [],
  },
  use_browser: {
    about: "Go forward, reload or close in the live browser.",
    input: z.object({ action: z.enum(["forward", "reload", "close"]) }),
    examples: ["Reload the website", "Close the browser"],
  },
  open_step: {
    about:
      "Open the settings of a step on the canvas, to fill them in. `name` is the step.",
    input: z.object({ name: text(80) }),
    examples: ["Open the settings of the Gmail step"],
  },
  search: {
    about:
      "Search the person's workflows or credentials, or the public templates.",
    input: z.object({
      where: z.enum(["workflows", "credentials", "templates"]),
      words: text(120),
    }),
    examples: ["Find my invoice workflows", "Search templates for Telegram"],
  },
  start_learning: {
    about:
      "Open the form for a new learning plan, filled in with what the person said. They press the button that builds it.",
    input: z.object({
      subject: text(200),
      hoursPerWeek: z.number().min(0.5).max(80).optional(),
      level: z.enum(["beginner", "intermediate", "advanced"]).optional(),
      depth: z.enum(["overview", "standard", "deep"]).optional(),
      finishBy: z.iso.date().optional().describe("yyyy-mm-dd"),
      goal: text(500).optional(),
    }),
    examples: [
      "Start learning Python, 5 hours a week",
      "Teach me Spanish as a beginner, by June",
    ],
  },
  open_language: {
    about:
      "Open a language they learn, or add it: everyday words, practice, and role-plays with you in it. Use it, not start_learning, unless they want a plan with hours or a date.",
    input: z.object({
      name: text(60).describe("The language, in English"),
      part: z.enum(["practice", "talk"]).optional(),
    }),
    examples: ["Teach me Mandarin", "Let's talk in Spanish"],
  },
  open_learning_plan: {
    about: "Open one of the person's learning plans by its subject.",
    input: z.object({ name: text(120) }),
    examples: ["Continue my Python plan"],
  },
  plan_life: {
    about:
      "Talk about what is going on in their life, or plan something bigger in it: a driving licence, a move, college, their week. It opens the talk in Life Quests, where you suggest quests with steps and days. `about`: what they told you, in their words.",
    input: z.object({ about: text(1000).optional() }),
    examples: [
      "Help me plan my week",
      "I want to talk about what's going on in my life",
    ],
  },
  add_quest: {
    about:
      'Put one thing to do in their Life Quests, with a reminder. `what` in their language. `when`, if they said, in English: "2027-01-08 17:00", or how often: "every weekday at 9:00". With more than one step: plan_life.',
    input: z.object({ what: text(300), when: text(80).optional() }),
    examples: [
      "Remind me to call the dentist tomorrow at 10",
      "Add a quest to apply for jobs every weekday at 9",
    ],
    asksFirst: true,
  },
  finish_quest: {
    about: "Tick off something they did in their Life Quests, by its name.",
    input: z.object({ name: text(160) }),
    examples: ["Mark call the dentist as done"],
    asksFirst: true,
  },
  track_money: {
    about:
      "Write down something they paid, or find out what they paid: to the dentist, for rent, when, how much is left. It opens the chat in Money, where you have all of it, and where they can send screenshots of payments. `about`: what they said, in their words.",
    input: z.object({ about: text(1000).optional() }),
    examples: [
      "I paid the dentist 500 today",
      "Did I pay the rent for June?",
    ],
  },
  open_file: {
    about:
      "Open one of the PDFs or Word files they gave you to read, to talk about it one on one. Without a name: the one file they have, or the page with all of them, where new ones are added. `start` begins right away: explain all of it simply, give its key points, or quiz them on it.",
    input: z.object({
      name: text(200).optional(),
      start: z.enum(["explain", "points", "quiz"]).optional(),
    }),
    examples: ["Explain my lease PDF", "Quiz me on my biology notes file"],
  },
  ask_files: {
    about:
      "Find something out in the PDFs and Word files they gave you to read, and tell them. Put the whole question in `question`, in their language, so it makes sense alone. `file` is a file's name: leave it out for the one that is open, or to look in all of them.",
    input: z.object({
      question: text(500),
      file: text(200).optional(),
    }),
    examples: [
      "What does my lease file say about the deposit?",
      "Search my files for the deadline",
    ],
  },
  show_guide: {
    about:
      "Show how to set something up, step by step: neon (a free database of their own, for quests, payments, files and codebases, the easiest way), supabase (the same at Supabase), files (talking with you about a PDF or Word file), codebases (understanding code), quests (Life Quests), money (keeping track of payments), ai (connecting a free AI), computer (their own, for job searches). Use it whenever they ask how to do one of these.",
    input: z.object({
      topic: z.enum(Object.keys(GUIDES) as [GuideId, ...GuideId[]]),
    }),
    examples: [
      "How do I make a database?",
      "How do I talk to you about a PDF?",
      "How do life quests work?",
    ],
  },
  add_credential: {
    about:
      "Open the form to save a key or token for a service. Never ask for the key itself: it is typed into the form.",
    input: z.object({ service: z.enum(ids(CREDENTIAL_CHOICES)).optional() }),
    examples: ["Add my Gemini key", "Connect Telegram"],
  },
  play_music: {
    about:
      "Play focus music. Leave the station out to carry on with the last one.",
    input: z.object({ station: z.enum(ids(STATION_CHOICES)).optional() }),
    examples: ["Play lo-fi", "Play rain sounds"],
  },
  control_music: {
    about: "Control the music that is playing. `volume` is 0 to 100.",
    input: z.object({
      action: z.enum([
        "pause",
        "resume",
        "stop",
        "next",
        "previous",
        "louder",
        "quieter",
        "volume",
      ]),
      volume: z.number().min(0).max(100).optional(),
    }),
    examples: ["Next song", "Set the volume to 30"],
  },
  set_theme: {
    about: "Change between light and dark mode.",
    input: z.object({ theme: z.enum(["light", "dark", "system", "toggle"]) }),
    examples: ["Dark mode"],
  },
  check: {
    about:
      "Look something up: runs left, approvals waiting, unread notifications, how many workflows or credentials there are, what to study next in their plans and languages, what is on in their Life Quests today, how many files they have and can still add, or the time or date.",
    input: z.object({
      what: z.enum([
        "runs",
        "approvals",
        "notifications",
        "workflows",
        "credentials",
        "learning",
        "quests",
        "files",
        "time",
        "date",
      ]),
    }),
    examples: ["How many runs do I have left?", "What's on for today?"],
  },
  go_back: {
    about: "Go back to the previous page.",
    input: z.object({}),
    examples: ["Go back"],
  },
  set_speech: {
    about: "Turn Pika's spoken replies on or off.",
    input: z.object({ on: z.boolean() }),
    examples: ["Mute yourself", "Talk to me"],
  },
  help: {
    about: "Show what Pika can do.",
    input: z.object({}),
    examples: ["What can you do?"],
  },
})

export type CommandId = keyof typeof COMMANDS

/** One thing to do: which command, and with what. */
export type Step = {
  [Id in CommandId]: {
    do: Id
    with: z.infer<(typeof COMMANDS)[Id]["input"]>
  }
}[CommandId]

export const COMMAND_IDS = Object.keys(COMMANDS) as CommandId[]

/** The live browser isn't finished, so only admins have these. */
const FOR_ADMINS: ReadonlySet<CommandId> = new Set<CommandId>([
  "open_site",
  "search_web",
  "find_products",
  "show_products",
  "open_product",
  "use_browser",
])
export const isForAdmins = (id: CommandId) => FOR_ADMINS.has(id)
export const commandsFor = (isAdmin: boolean) =>
  COMMAND_IDS.filter((id) => isAdmin || !isForAdmins(id))

/** Those that use the page that is open, whatever page that is. See client/hands.ts. */
const PAGE_COMMANDS = [
  "look",
  "press",
  "fill_in",
  "read_page",
  "scroll",
  "open_step",
] as const
export type PageStep = Extract<Step, { do: (typeof PAGE_COMMANDS)[number] }>

export const isPageStep = (step: Step): step is PageStep =>
  (PAGE_COMMANDS as readonly string[]).includes(step.do)

/** Those that use the workflow that is open. */
const CANVAS_COMMANDS: ReadonlySet<CommandId> = new Set<CommandId>([
  "rename_workflow",
  "add_steps",
  "connect_steps",
  "save_workflow",
  "run_workflow",
])

/** Whether it needs what is on the screen now, so a page that is still loading has to be there first. */
export const usesScreen = (step: Step) =>
  isPageStep(step) || CANVAS_COMMANDS.has(step.do)

/** What came of these is only heard or read in the conversation. All others show it on the page. */
const ONLY_TOLD: ReadonlySet<CommandId> = new Set<CommandId>([
  "look",
  "read_page",
  "show_products",
  "ask_files",
  "show_guide",
  "play_music",
  "control_music",
  "check",
  "set_speech",
  "help",
])
export const showsOnPage = (step: Step) => !ONLY_TOLD.has(step.do)

export const isCommand = (id: unknown): id is CommandId =>
  typeof id === "string" && Object.hasOwn(COMMANDS, id)

/** An AI writes `true` or 5 where words are expected. */
function inWords(input: unknown): unknown {
  if (!input || typeof input !== "object" || !("text" in input)) return input
  const { text } = input
  return {
    ...input,
    text:
      typeof text === "boolean"
        ? text
          ? "on"
          : "off"
        : typeof text === "number"
          ? String(text)
          : text,
  }
}

/** Reads a step someone else wrote (an AI, say). Null when Pika can't do it, or it isn't put right. */
export function toStep(id: unknown, input: unknown): Step | null {
  if (!isCommand(id)) return null
  const checked = COMMANDS[id].input.safeParse(inWords(input) ?? {})
  return checked.success ? ({ do: id, with: checked.data } as Step) : null
}

/** Whether to ask before doing it. Making an empty workflow is harmless; one with steps is shown first. */
export const asksFirst = (step: Step) =>
  Boolean((COMMANDS[step.do] as Command).asksFirst) ||
  (step.do === "create_workflow" && Boolean(step.with.steps?.length))
