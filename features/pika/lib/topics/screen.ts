/**
 * Using the page that is open, whatever page that is: "press Send", "type Hello in the title", "turn on the minimap",
 * "scroll down". Many of these words can also mean something else. Then it counts only when such a thing is on the page.
 */
import type { Step } from "../commands"
import { act, GUESS, SURE, type Scene, type Understanding } from "../meaning"
import { NODE_CHOICES, pick, pickPage } from "../names"
import { FILLABLE, findControl, type Control, type Kind } from "../screen"
import { matches, rawOf, textOf, wholeOf, type Word } from "../text"
import { bare } from "../words"

/** One way to read a sentence as something to do on a page. */
type Reading = {
  step: Step
  /** What has to be on the page for it. */
  target: Word[]
  kinds?: ReadonlySet<Kind>
  /** What the list has to offer: "large" for "make the text size large". */
  option?: string
  /** Something like that name is enough: "push" for "Also send as a push message". */
  loose?: boolean
  /** It can't mean anything else, so it is done, or said that there is no such thing on the page. */
  sure?: boolean
  /** It means something else if there is no such thing on the page: "what is the capital of France". */
  here?: boolean
  /** Only a name, which may well belong to something else in the app. */
  name?: boolean
}

const TURNED: ReadonlySet<Kind> = new Set<Kind>(["switch", "tick box"])
const TYPED: ReadonlySet<Kind> = new Set<Kind>(["field"])
const CHOSEN: ReadonlySet<Kind> = new Set<Kind>(["list"])

const nameOf = (words: Word[]) => rawOf(words).slice(0, 160)

const press = (target: Word[], how: Partial<Reading> = {}): Reading => ({
  step: { do: "press", with: { name: nameOf(target) } },
  target,
  ...how,
})
const fillIn = (
  target: Word[],
  text: Word[] | string,
  how: Partial<Reading> = {}
): Reading => ({
  step: {
    do: "fill_in",
    with: {
      field: nameOf(target),
      text: (typeof text === "string" ? text : wholeOf(text)).slice(0, 4000),
    },
  },
  target,
  kinds: FILLABLE,
  ...how,
})

/** "See you in June in the title" can be split at each "in". The last is the likeliest. */
function splitsAt(words: Word[], between: RegExp) {
  const splits: [before: Word[], after: Word[]][] = []
  for (let at = words.length - 2; at > 0; at--)
    if (between.test(words[at].text))
      splits.push([words.slice(0, at), words.slice(at + 1)])
  return splits
}

/** "Text size large" is a name and what follows it. Where one ends, only the page can tell. */
const splitsAnywhere = (words: Word[]) =>
  words
    .slice(1, 6)
    .map((_, at) => [words.slice(0, at + 1), words.slice(at + 1)] as const)
    .reverse()

const INTO = /^(in|into|as|for|under|on)$/
const PART = "(tab|menu|button|dropdown|section|option|link)"

function readings(words: Word[]): Reading[] {
  const found: Reading[] = []

  const typed = matches(
    words,
    "(type|type in|enter|fill in) {all}",
    "(write|put|paste|insert|choose|select|pick|set) {all}"
  )
  if (typed?.all)
    for (const [text, field] of splitsAt(typed.all, INTO))
      found.push(
        fillIn(field, text, { sure: /^(type|enter|fill)$/.test(words[0].text) })
      )
  const filled = matches(
    words,
    "(fill|fill in|fill out|complete) {field} with {text}",
    "(in|into|for|under) {field} (type|write|enter|put) {text}"
  )
  if (filled?.field)
    found.unshift(fillIn(filled.field, filled.text!, { sure: true }))
  const after = matches(words, "(type|write|enter|put) (in|into) {all}")
  if (after?.all)
    for (const [field, text] of splitsAnywhere(after.all))
      found.push(fillIn(field, text, { kinds: TYPED, here: true }))
  const set = matches(words, "(set|change|switch|update) {field} to {text}")
  if (set?.field) found.push(fillIn(set.field, set.text!))
  const said = matches(words, "{field} (is|should be|should say|says) {text}")
  if (said?.field) found.push(fillIn(said.field, said.text!, { here: true }))
  const made = matches(words, "(make|set|change|switch|put) {all}")
  if (made?.all)
    for (const [field, text] of splitsAnywhere(made.all))
      found.push(
        fillIn(field, text, { kinds: CHOSEN, option: textOf(text), here: true })
      )
  // "Sort by name" chooses "Name" in the list that is called "Sort workflows".
  const sorted = matches(
    words,
    "(sort|order) (it|them|this|these|the list|everything)? by (the)? {text}"
  )
  if (sorted?.text)
    found.push(
      fillIn([{ raw: "sort", text: "sort" }], sorted.text, {
        kinds: CHOSEN,
        loose: true,
      })
    )
  const emptied = matches(
    words,
    "(clear|empty|clear out|erase) {field}",
    "(delete|remove|clear|erase) (the|all the|all)? (text|words|everything|whats) (in|from) {field}"
  )
  if (emptied?.field) found.push(fillIn(emptied.field, "", { kinds: TYPED }))

  const on = matches(
    words,
    "(turn on|switch on|enable|activate|tick|check) {field}",
    "(turn|switch) {field} on",
    "{field} on"
  )
  const off = matches(
    words,
    "(turn off|switch off|disable|deactivate|untick|uncheck) {field}",
    "(turn|switch) {field} off",
    "{field} off"
  )
  const turned = on?.field ?? off?.field
  if (turned)
    found.push(
      fillIn(turned, on ? "on" : "off", { kinds: TURNED, loose: true })
    )

  if (matches(words, "(press|hit) (escape|esc)"))
    found.push(press([{ raw: "close", text: "close" }], { sure: true }))
  const pressed = matches(
    words,
    "(press|click|tap|hit) (on)? {name}",
    `push (the|that)? {name} ${PART}`
  )
  if (pressed?.name) found.push(press(pressed.name, { sure: true }))

  // "Open the Payments tab", and "open Payments", if that isn't a page of its own.
  const tab = matches(
    words,
    `(open|show|view|go to|switch to|select|choose|pick|expand|push|use) (the)? {name} ${PART}`
  )
  if (tab?.name) found.push(press(tab.name))
  // "Save it" is the button that says "Save changes".
  const verb = matches(
    words,
    "{verb} (it|this|that|them|now|the form|the message|changes|my changes|the changes|everything)?"
  )
  if (verb?.verb && ACTS.test(textOf(verb.verb))) found.push(press(verb.verb))
  if (
    matches(
      words,
      "clear (the|my|all)? (filters|filter|search|selection|dates)"
    )
  )
    found.push(press(words))

  const opened = matches(
    words,
    "(open|show|view|go to|switch to|select|choose|pick|expand|push) (the)? {name}"
  )
  if (opened?.name) found.push(press(opened.name, { name: true }))
  // The name alone: "new folder", "show more".
  found.push(press(words, { name: true }))
  return found
}

/** What many buttons begin with. */
const ACTS =
  /^(save|send|submit|publish|post|apply|confirm|create|update|finish|continue|connect|share|start|add|next|previous)$/

/** Whether it is what a page of the app is called, which goes before a button with that name. */
function namesPage(words: Word[], scene: Scene) {
  const page = pickPage(bare(words, "page", "screen"), scene)
  return page !== null && "item" in page && page.score > 0.94
}

function fits(
  { target, kinds, option, loose, sure }: Reading,
  controls: Control[]
) {
  const found = findControl(
    nameOf(target),
    kinds ? controls.filter(({ kind }) => kinds.has(kind)) : controls
  )
  if (!found) return null
  if (option === undefined) return found.exact || loose || sure ? found : null
  // "Make the text size large" is only that if it has a "Large".
  const [control] = "item" in found ? [found.item] : found.between
  const has = control.options?.map((name) => name.toLowerCase())
  return found.exact && (!has || has.includes(option)) ? found : null
}

/** Something that is on the page now. `names`: also when only its name was said, like "new folder". */
export function onScreen(
  words: Word[],
  scene: Scene,
  names: boolean
): Understanding | null {
  const screen = scene.screen?.()
  if (!screen) return null
  const controls = screen.controls.filter((control) => !control.frame)
  for (const reading of readings(words)) {
    const { step, target, name } = reading
    if (name && (!names || namesPage(target, scene))) continue
    if (fits(reading, controls)) return act(step)
    // "Save" for "Save changes".
    const starts = textOf(target)
    if (
      step.do === "press" &&
      ACTS.test(starts) &&
      controls.some(({ name }) => name.toLowerCase().startsWith(`${starts} `))
    )
      return act(step)
  }
  return null
}

const setting = (kind: Kind, name: string): Control => ({
  kind,
  name,
  within: "",
})
/** What is set on the settings page. These can be asked for from anywhere: "turn on snap to grid". */
export const SETTINGS: Control[] = [
  setting("list", "Accent color"),
  setting("list", "Font"),
  setting("list", "Text size"),
  setting("list", "Canvas background"),
  setting("switch", "Reduce motion"),
  setting("switch", "Snap to grid"),
  setting("switch", "Show minimap"),
]
const SETTINGS_PAGE = "/settings"

/**
 * The same for something that isn't on the page: it is on the settings page, or on one that is only just being opened.
 * And what can't mean anything else is tried, so Pika says that there is no such thing here.
 */
export function onPage(words: Word[], scene: Scene): Understanding | null {
  const ways = readings(words)
  for (const reading of ways) {
    const { step } = reading
    if (step.do !== "fill_in" || reading.name) continue
    const found = fits({ ...reading, sure: false }, SETTINGS)
    if (!found || !("item" in found)) continue
    const steps: Step[] = [
      { do: "fill_in", with: { ...step.with, field: found.item.name } },
    ]
    if (scene.path !== SETTINGS_PAGE)
      steps.unshift({ do: "open_page", with: { page: SETTINGS_PAGE } })
    return { kind: "do", steps, sure: SURE }
  }
  const reading = ways.find(
    ({ sure, kinds, here }) => sure || (!scene.screen && kinds && !here)
  )
  if (reading) return act(reading.step)
  // In a window with something to fill in it is about that. Then Pika says what there is instead.
  const { over = null, controls = [] } = scene.screen?.() ?? {}
  const meant =
    over && controls.some(({ kind }) => FILLABLE.has(kind))
      ? ways.find(({ kinds, here }) => kinds && !here)
      : null
  return meant ? act(meant.step, GUESS) : null
}

const WINDOW = "(window|dialog|popup|pop up|menu|box|sheet|panel|form)"
const HERE = "(this|the|that)"
const PAGE = "(page|screen|window|tab|site)"
const MORE = "(a bit|a little|more|further|again|some more)"
const ENDS = {
  top: "(top|start|beginning|very top)",
  bottom: "(bottom|end|very bottom)",
} as const

function scrolling(words: Word[]): Understanding | null {
  for (const to of ["down", "up"] as const)
    if (
      matches(
        words,
        `(scroll|scroll it|scroll the page|page|go|move) ${to} ${MORE}?`
      )
    )
      return act({ do: "scroll", with: { to } })
  for (const to of ["top", "bottom"] as const)
    if (
      matches(
        words,
        `(scroll|scroll the page|jump|go|take me|go back|back) (all the way|down|up)? (to)? (the)? ${ENDS[to]} (of the page|of this page|of it)?`,
        `(scroll|go) all the way ${to === "top" ? "up" : "down"}`
      )
    )
      return act({ do: "scroll", with: { to } })
  return matches(words, "(keep scrolling|scroll|scroll more|scroll further)")
    ? act({ do: "scroll", with: { to: "down" } })
    : null
}

/** About the page as a whole: moving it, closing what is over it, and what it says. */
export function pageAsWhole(words: Word[]): Understanding | null {
  if (
    matches(
      words,
      "close",
      "close (it|this|that)",
      `(close|exit|dismiss|leave) ${HERE}? ${WINDOW}`,
      `get out of ${HERE} ${WINDOW}`
    )
  )
    return act({ do: "press", with: { name: "close" } })
  const scrolled = scrolling(words)
  if (scrolled) return scrolled

  if (
    matches(
      words,
      `(whats|what is|what do you see|what can you see|what do i see) on ${HERE} ${PAGE}`,
      "(what|which) (buttons|fields|options|things) are (there|here|on this page)",
      "what (can|could|do) i do (here|on this page|with this page|on this screen)",
      "(where am i|which page is this|what page is this|what page am i on|which page am i on|what do you see)",
      `(whats|what is) ${HERE} ${PAGE} (for|about)?`,
      `(look at|describe) ${HERE} ${PAGE}`
    )
  )
    return act({ do: "look", with: {} })
  // An AI that reads it does this better.
  if (matches(words, `(explain|summarise|summarize) ${HERE} ${PAGE} (to me)?`))
    return act({ do: "look", with: {} }, GUESS)

  if (
    matches(
      words,
      `read ${HERE} ${PAGE} (to me|aloud|out|out loud)?`,
      "read (it|this|that) (to me|aloud|out|out loud)",
      `what does ${HERE} ${PAGE} say`,
      `read (me)? (whats|what is) on ${HERE} ${PAGE}`
    )
  )
    return act({ do: "read_page", with: {} })
  const field = matches(
    words,
    "read (me)? (whats|what is|what i wrote|what i typed|what it says) in {field}",
    "(what did i|what have i) (type|write|typed|written) in {field}"
  )?.field
  return field ? act({ do: "read_page", with: { field: nameOf(field) } }) : null
}

/** "Open the settings of the Gmail step", when there is one on the canvas. */
export function stepSettings(
  words: Word[],
  scene: Scene
): Understanding | null {
  if (!scene.canvas?.length) return null
  const { name } =
    matches(
      words,
      "(open|show|edit|change|go to|see) (the)? (settings|options|setup|details) (of|for|from|in) (the|my)? {name}",
      "(open|show|edit|change|configure|setup|fill in|double click|double click on) (the|my)? {name} (settings|options|setup|details|step|node|block)",
      "(configure|setup|edit|open|double click|double click on) (the|my)? {name}"
    ) ?? {}
  if (!name) return null
  const types = new Set(scene.canvas.map(({ type }) => type))
  const found = pick(
    bare(name, "step", "node", "block", "settings"),
    NODE_CHOICES.filter(({ id }) => types.has(id))
  )
  return found && "item" in found
    ? act({ do: "open_step", with: { name: found.item.label } })
    : null
}

/** A message to everyone who uses the app is written on a page of the admin panel. An AI writes it as well. */
export function toEveryone(words: Word[], { isAdmin }: Scene) {
  const EVERYONE =
    "(all users|users|the users|my users|all my users|all the users|every user|everyone|everybody|all people|people|all members)"
  const NEWS =
    "(notification|push notification|push message|announcement|message|update|product update|news)"
  if (
    !isAdmin ||
    !matches(
      words,
      `(push|send|write|post|publish|make|create|send out|new) (a|an|the|new|another|a new)? ${NEWS} (to|for) ${EVERYONE} {rest}?`,
      `(notify|tell|inform|message|update) ${EVERYONE} {rest}?`,
      `(push|send|post|publish) (a|an|the|new|another|a new)? ${NEWS} (in|on|under|from) (whats new|the whats new page|announcements) {rest}?`
    )
  )
    return null
  const steps: Step[] = [
    { do: "open_page", with: { page: "/admin/announcements" } },
    { do: "look", with: {} },
  ]
  return { kind: "do", steps, sure: GUESS } satisfies Understanding
}
