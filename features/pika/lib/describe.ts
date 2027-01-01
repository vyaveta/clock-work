/** Steps in words: on the buttons to choose between, and in the question before something is done. */
import { describeDelay } from "@/features/executions/components/delay/config"
import { clockHere } from "@/features/quests/lib/clock"
import { NO_DAY, readQuest, whenOf } from "@/features/quests/lib/quick-add"
import type { Step, StepSpec } from "./commands"
import { GUIDES } from "./guides"
import { ENGINES } from "./site"
import {
  CREDENTIAL_CHOICES,
  NODE_CHOICES,
  PAGES,
  STATION_CHOICES,
  type Named,
} from "./names"
import { parseSchedule, parseWait, type Timetable } from "./phrases"

const labelIn = (choices: Named[], id: string | undefined) =>
  choices.find((choice) => choice.id === id)?.label ?? ""

export const pageLabel = (page: string) => labelIn(PAGES, page)
export const nodeLabel = (type: string) => labelIn(NODE_CHOICES, type) || "Step"
export const stationLabel = (id: string) => labelIn(STATION_CHOICES, id)
export const serviceLabel = (type: string) => labelIn(CREDENTIAL_CHOICES, type)

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

export function describeTimetable({ repeat, daysOfWeek, times }: Timetable) {
  const at =
    times.length > 3
      ? `${times.length} times a day`
      : `at ${times.join(" and ")}`
  if (repeat === "daily") return `daily ${at}`
  if (daysOfWeek.join() === "1,2,3,4,5") return `weekdays ${at}`
  return `${daysOfWeek.map((day) => DAYS[day]).join(", ")} ${at}`
}

/** "Delay (10 minutes)", "Schedule (weekdays at 09:00)", "Gmail". */
export function describeSpec({ node, wait, when }: StepSpec) {
  const length = node === "DELAY" ? parseWait(wait) : null
  const times = node === "SCHEDULE_TRIGGER" ? parseSchedule(when) : null
  const detail = length
    ? describeDelay(length)
    : times
      ? describeTimetable(times)
      : ""
  return detail ? `${nodeLabel(node)} (${detail})` : nodeLabel(node)
}

/** "a", "a and b", "a, b and c". */
export const listed = (items: string[]) =>
  items.length < 2
    ? (items[0] ?? "")
    : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`

const quoted = (name: string) => `“${name}”`
const short = (text: string) =>
  text.length > 60 ? `${text.slice(0, 59).trimEnd()}…` : text

/** What a step does, as a button or a question says it: "Open Credentials". */
export function describeStep(step: Step): string {
  switch (step.do) {
    case "open_page":
      return `Open ${pageLabel(step.with.page)}`
    case "open_workflow":
      return step.with.name
        ? `Open ${quoted(step.with.name)}`
        : "Open your last workflow"
    case "create_workflow":
      return `Create ${step.with.name ? quoted(step.with.name) : "a new workflow"}`
    case "rename_workflow":
      return `Rename this workflow to ${quoted(step.with.name)}`
    case "add_steps":
      return `Add ${listed(step.with.steps.map(describeSpec))}`
    case "connect_steps":
      return `Connect ${step.with.from} to ${step.with.to}`
    case "save_workflow":
      return "Save this workflow"
    case "run_workflow":
      return step.with.name
        ? `Run ${quoted(step.with.name)}`
        : "Run this workflow"
    case "look":
      return "See what is on this page"
    case "press":
      return `Press ${quoted(step.with.name)}`
    case "fill_in": {
      const { field, text } = step.with
      if (/^(on|off)$/i.test(text))
        return `Turn ${text.toLowerCase()} ${quoted(field)}`
      return text
        ? `Put ${quoted(short(text))} in ${quoted(field)}`
        : `Empty ${quoted(field)}`
    }
    case "read_page":
      return step.with.field
        ? `Read what is in ${quoted(step.with.field)}`
        : "Read this page"
    case "scroll":
      return `Scroll ${/^(top|bottom)$/.test(step.with.to) ? "to the " : ""}${step.with.to}`
    case "open_site":
      return `Open ${short(step.with.address)}`
    case "search_web":
      return `Search ${step.with.engine ? ENGINES[step.with.engine].name : "the web"} for ${quoted(short(step.with.words))}`
    case "find_products":
      return `Find ${quoted(short(step.with.what))}${step.with.sites ? ` on ${listed(step.with.sites.map(short))}` : ""}`
    case "show_products":
      return "Show what was found"
    case "open_product":
      return "Open it"
    case "use_browser":
      return {
        forward: "Go forward",
        reload: "Reload the website",
        close: "Close the browser",
      }[step.with.action]
    case "open_step":
      return `Open the settings of ${step.with.name}`
    case "search":
      return `Search ${step.with.where} for ${quoted(step.with.words)}`
    case "start_learning":
      return `Plan how to learn ${step.with.subject}`
    case "open_language":
      return `${{ practice: "Practise", talk: "Talk in", learn: "Learn" }[step.with.part ?? "learn"]} ${step.with.name}`
    case "open_learning_plan":
      return `Open your ${step.with.name} plan`
    case "plan_life":
      return "Talk about it in Life Quests"
    case "track_money":
      return "Look at it in Money"
    case "add_quest": {
      const clock = clockHere()
      const quest = readQuest(step.with, clock)
      if (!quest) return "Add a quest"
      const when = whenOf(quest, clock.today)
      return `Add ${quoted(quest.title)} to your quests${when === NO_DAY ? "" : ` (${when})`}`
    }
    case "finish_quest":
      return `Mark ${quoted(step.with.name)} as done`
    case "open_file":
      return step.with.name
        ? `Open ${quoted(step.with.name)}`
        : "Open your files"
    case "ask_files":
      return `Look in ${step.with.file ? quoted(step.with.file) : "your files"}`
    case "show_guide": {
      const { title } = GUIDES[step.with.topic]
      return `Show me how to ${title.charAt(0).toLowerCase()}${title.slice(1).replace("talk to me", "talk to you")}`
    }
    case "add_credential":
      return step.with.service
        ? `Add a ${serviceLabel(step.with.service)} credential`
        : "Add a credential"
    case "play_music":
      return step.with.station
        ? `Play ${stationLabel(step.with.station)}`
        : "Play music"
    case "control_music":
      return step.with.action === "volume"
        ? `Set the volume to ${step.with.volume ?? 50}%`
        : {
            pause: "Pause the music",
            resume: "Play the music",
            stop: "Stop the music",
            next: "Next track",
            previous: "Previous track",
            louder: "Turn the music up",
            quieter: "Turn the music down",
          }[step.with.action]
    case "set_theme":
      return step.with.theme === "toggle"
        ? "Switch the theme"
        : `Use the ${step.with.theme} theme`
    case "check":
      return step.with.what === "quests"
        ? "See what is on today"
        : `Check ${step.with.what}`
    case "go_back":
      return "Go back"
    case "set_speech":
      return step.with.on ? "Turn on spoken replies" : "Turn off spoken replies"
    case "help":
      return "Show what I can do"
  }
}

/** What Pika asks before it does something that changes or starts anything. */
export function questionBefore(steps: Step[]): string {
  const [only] = steps
  if (steps.length === 1 && only.do === "create_workflow" && only.with.steps)
    return `${describeStep(only)} with ${listed(only.with.steps.map(describeSpec))}?`
  const parts = steps.map(describeStep)
  return `${listed(parts.map((part, index) => (index ? part.charAt(0).toLowerCase() + part.slice(1) : part)))}?`
}
