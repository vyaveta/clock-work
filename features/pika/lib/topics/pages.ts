/** Getting around: opening pages and workflows, searching, and looking things up. */
import type { Step } from "../commands"
import {
  act,
  ask,
  choose,
  GUESS,
  say,
  type Scene,
  type Understanding,
} from "../meaning"
import { HOME_PAGE, isAdminPage, pickPage } from "../names"
import { findControl, type Control, type Kind } from "../screen"
import { matches, rawOf, textOf, type Word } from "../text"
import { bare } from "../words"
import { languageIn } from "./languages"

const PLACES: [
  where: "workflows" | "credentials" | "templates",
  names: string,
][] = [
  [
    "templates",
    "templates|template|explore|community|public workflows|the community|shared workflows",
  ],
  ["credentials", "credentials|credential|keys|api keys"],
  ["workflows", "workflows|workflow|flows|automations"],
]

/** Pages that `search` looks through by itself, and then says what it has found. */
const SEARCHED = /^\/(workflows|credentials|explore)$/

/** The page, or the window over it, can have a search field of its own: for the topics of a learning plan, say. */
function onThisPage(words: Word[], scene: Scene): Understanding | null {
  const { over = null, controls = [] } = scene.screen?.() ?? {}
  if (!over && SEARCHED.test(scene.path)) return null
  const fields = controls.filter(
    ({ kind, name, frame, off }) =>
      kind === "field" &&
      !frame &&
      !off &&
      /^(search|find|filter)\b/i.test(name)
  )
  const searchIn = (field: Control, text: Word[]) =>
    act({
      do: "fill_in",
      with: { field: field.name, text: rawOf(text).slice(0, 120) },
    })

  const named = matches(
    words,
    "(search|search in|search through|filter|look in) (the|my|these|all)? {field} (for|by) {text}"
  )
  const found = named?.field && findControl(rawOf(named.field), fields)
  if (found && "item" in found) return searchIn(found.item, named!.text!)
  const said = matches(
    words,
    "(search for|look for|look up|search|find|find me|filter by|filter on) (the|a|an|any|some)? {text}"
  )
  return said?.text && fields.length ? searchIn(fields[0], said.text) : null
}

export function search(words: Word[], scene: Scene): Understanding | null {
  if (
    matches(
      words,
      "(find|search|look for|search for|get|show|show me|find me) (me)? (a|some|new|more|the)? (jobs|job|internships|vacancies|job openings) {rest}?"
    )
  )
    return act({ do: "open_page", with: { page: "/campaigns/jobs" } }, 0.8)

  if (
    matches(
      words,
      "google {x}",
      "(search|look up|browse) (on)? (the)? (web|internet|online|google|net) (for)? {x}?",
      "(search|look) (for)? {x} (online|on google|on the web|on the internet)"
    )
  )
    return say(
      "Search sites turn automated browsers like mine away, so I can't search the whole web. Name a site, and I'll look there: “open decathlon.in and search for football shirts”.",
      GUESS
    )

  const FIND =
    "(search|find|look|look for|search for|find me|look up|show me|filter)"
  for (const [where, names] of PLACES) {
    const said = matches(
      words,
      `${FIND} (for)? (my|the|a|any|all|some)? {words} (in|on|under|inside|from|among) (my|the|all)? (${names})`,
      `(search|find|look in|filter|browse) (in)? (my|the|a|any|all|some)? (${names}) (for|about|named|called|with|to|matching) {words}`,
      `(find|search for|look for|find me|get me|search|show me) (my|the|a|any|all|some)? {words} (${names})`,
      `(show|get|give|find) (me)? (a|some|any)? (${names}) (for|about|with|to) {words}`
    )
    if (said?.words) {
      const wanted = rawOf(bare(said.words, "in", "on", "for")).slice(0, 120)
      if (wanted) return act({ do: "search", with: { where, words: wanted } })
    }
  }

  const here = onThisPage(words, scene)
  if (here) return here

  const have = matches(
    words,
    "(do i have|is there|have i got|did i make) (a|an|any)? (workflow|workflows|automation) (for|about|called|named|that uses|with) {words}"
  )
  if (have?.words)
    return act({
      do: "search",
      with: {
        where: "workflows",
        words: rawOf(bare(have.words)).slice(0, 120),
      },
    })

  const where = scene.path.startsWith("/credentials")
    ? "credentials"
    : scene.path.startsWith("/explore")
      ? "templates"
      : "workflows"
  const any = matches(
    words,
    "(search|find|look for|search for|look up|find me) (my|the|a|any|some)? {words}"
  )
  if (any?.words && !/^(for|something)$/.test(textOf(any.words)))
    return act(
      { do: "search", with: { where, words: rawOf(any.words).slice(0, 120) } },
      0.8
    )
  if (
    matches(
      words,
      "(search|find|look for|search for) (for)? (something|a workflow|workflows|something for me)?"
    )
  )
    return ask("What should I look for?", {
      do: "search",
      field: "words",
      with: { where },
    })
  return null
}

export function questions(words: Word[]): Understanding | null {
  const said = textOf(words)
  const check = (what: Extract<Step, { do: "check" }>["with"]["what"]) =>
    act({ do: "check", with: { what } })
  if (
    matches(
      words,
      "(what|whats|what is) (time|the time) (is it|now)?",
      "tell me the time",
      "(the)? time"
    )
  )
    return check("time")
  if (
    matches(
      words,
      "(what|whats|what is) (date|day|the date|the day|todays date) (is it|today|is today|is it today)?",
      "tell me the (date|day)"
    )
  )
    return check("date")

  const asking =
    /^(how|what|whats|which|do|did|is|are|any|have|check|tell|show|am|where)\b/.test(
      said
    )
  if (!asking) return null
  if (
    /\b(runs?|executions?|usage|quota|limit)\b/.test(said) &&
    /\b(left|remaining|remain|many|much|usage|quota|limit|used)\b/.test(said)
  )
    return check("runs")
  if (
    /\b(approvals?|approve)\b/.test(said) &&
    /\b(any|many|waiting|pending|have|need|there)\b/.test(said)
  )
    return check("approvals")
  if (
    /\b(notifications?|alerts?)\b/.test(said) &&
    /\b(any|many|new|unread|have|there)\b/.test(said)
  )
    return check("notifications")
  if (
    /^(whats new|anything new|did i miss anything|what did i miss)$/.test(said)
  )
    return check("notifications")
  if (
    /\bhow (many|big|long|large)\b.*\b(files?|pdfs?|documents?|pages)\b/.test(
      said
    ) ||
    /\b(files?|pdfs?|documents?|pages?)\b.*\b(limit|left|allowed)\b/.test(said)
  )
    return check("files")
  if (/\bhow many\b.*\bworkflows?\b/.test(said)) return check("workflows")
  if (/\bhow many\b.*\b(credentials?|keys?)\b/.test(said))
    return check("credentials")
  if (
    /\bwhat (should|do|can) i (learn|study|revise|review)\b/.test(said) ||
    /\b(whats|what is) next in my (learning|studies|plan|course)\b/.test(
      said
    ) ||
    /\bhow (is|are) my (learning|studies|study|courses?|plans?)\b/.test(said) ||
    /\b(reviews? due|my streak|learning progress|study progress)\b/.test(said)
  )
    return check("learning")
  return null
}

const LEADS_ON: ReadonlySet<Kind> = new Set<Kind>(["link", "tab", "button"])

const OPEN =
  "(open|open up|show|show me|go to|goto|take me to|bring up|launch|visit|view|see|navigate to|switch to|jump to|get me to|head to|bring me to|pull up|display|check|look at|where is|where are|start|list|list my|what are my|whats in my)"

export function pages(words: Word[], scene: Scene): Understanding | null {
  if (
    matches(
      words,
      "(go)? back",
      "(go|take me) (back)? (to)? (the)? (previous|last) (page|screen)"
    )
  )
    return act({ do: "go_back", with: {} })
  if (matches(words, "(go|take me|bring me|get me) (back)? home"))
    return act({ do: "open_page", with: { page: HOME_PAGE } })

  if (
    matches(
      words,
      `${OPEN} (my|the)? (last|latest|most recent|recent|newest|previous) (workflow|flow|automation|one)`,
      "(continue|resume|edit) (my|the)? (last|latest|most recent|recent|newest|previous) (workflow|flow|automation)"
    )
  )
    return act({ do: "open_workflow", with: {} })
  const open = matches(words, `${OPEN} {what}`)
  const what = bare(
    open?.what ?? words,
    "page",
    "screen",
    "tab",
    "section",
    "panel",
    "list",
    "view",
    "folder"
  )
  // "The waiting list" is called that, "the credentials list" isn't.
  const asked = open?.what ?? words
  const pageFor = (isAdmin: boolean) => {
    const pages = [asked, bare(asked), what].map((name) =>
      pickPage(name, { ...scene, isAdmin })
    )
    return (
      pages.find((page) => page && "item" in page && page.score > 0.94) ??
      pages[2]
    )
  }
  const found = pageFor(scene.isAdmin)
  if (open && !found && !scene.isAdmin) {
    const page = pageFor(true)
    if (page && "item" in page && isAdminPage(page.item.id))
      return say("Only an admin can open that page.")
  }

  // A page's name on its own is enough, if it is exactly that: "credentials".
  if (found && "item" in found && (open || found.score > 0.94))
    return act({ do: "open_page", with: { page: found.item.id } })
  if (found && "between" in found && open)
    return choose(
      "Which page?",
      found.between.map((item) => ({
        do: "open_page",
        with: { page: item.id },
      }))
    )
  if (!open?.what || textOf(open.what) === "me") return null

  const named = matches(
    words,
    `${OPEN} (my|the)? (workflow|flow|automation) (called|named)? {name}`,
    `${OPEN} (my|the)? {name} (workflow|flow|automation)`
  )
  if (named?.name)
    return act({
      do: "open_workflow",
      with: { name: rawOf(bare(named.name)).slice(0, 120) },
    })

  if (
    !/^(open|go|goto|show|launch|edit|view)$/.test(words[0].text) ||
    !what.length ||
    what.length > 6
  )
    return null
  const name = rawOf(what).slice(0, 120)
  // "Open spanish" is the plan on this page that is called "Spanish from zero".
  const links = scene
    .screen?.()
    .controls.filter(({ kind, frame }) => LEADS_ON.has(kind) && !frame)
  if (links && findControl(name, links))
    return act({ do: "press", with: { name } }, 0.8)
  const language = languageIn(what)
  if (language) return act({ do: "open_language", with: { name: language } })
  // "Open invoices" may well be a workflow. If there is none, that is what Pika says.
  return act({ do: "open_workflow", with: { name } }, GUESS)
}
