/**
 * Using the page that is open, whatever page that is: "press Send", "type Hello in the title", "turn on the minimap",
 * "scroll down". Many of these words can also mean something else. Then it counts only when such a thing is on the page.
 */
import type { Step } from "../commands"
import {
  act,
  GUESS,
  say,
  SURE,
  type Scene,
  type Understanding,
} from "../meaning"
import { isAdminPage, NODE_CHOICES, pick, pickPage } from "../names"
import {
  FILLABLE,
  findControl,
  labelsOf,
  optionNamed,
  SENDS,
  type Control,
  type Kind,
} from "../screen"
import {
  COMMA,
  matches,
  rawOf,
  readWords,
  splitList,
  textOf,
  trimWords,
  wholeOf,
  type Word,
} from "../text"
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
  const called = matches(words, "(call|name|title) (it|this|that) {text}")
  if (called?.text)
    found.push(
      fillIn([{ raw: "name", text: "name" }], called.text, {
        kinds: TYPED,
        loose: true,
      })
    )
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
  if (emptied?.field)
    found.push(fillIn(emptied.field, "", { kinds: TYPED, loose: true }))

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
  // "Hide the minimap" turns off "Show minimap".
  const shown = matches(words, "(show|hide) (the|my|all)? {field}")
  if (shown?.field)
    found.push(
      fillIn(
        [{ raw: "show", text: "show" }, ...shown.field],
        words[0].text === "show" ? "on" : "off",
        { kinds: TURNED, here: true }
      )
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
  if (verb?.verb && ACTS.test(textOf(verb.verb)))
    found.push(press(verb.verb, { sure: textOf(verb.verb) === "submit" }))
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
  return found
}

/** What is called that, word for word: "new folder", "show more". A switch is turned on by it. */
function calledThat(words: Word[], controls: Control[]): Step | null {
  const found = findControl(nameOf(words), controls)
  if (!found?.exact) return null
  return "item" in found && TURNED.has(found.item.kind)
    ? fillIn(words, "on").step
    : press(words).step
}

/** What many buttons begin with. */
const ACTS =
  /^(save|send|submit|publish|post|apply|confirm|create|update|finish|continue|connect|share|start|add|next|previous)$/

/** The page of the app that is called that. */
function pageCalled(words: Word[], scene: Scene) {
  const page = pickPage(bare(words, "page", "screen"), scene)
  return page && "item" in page && page.score > 0.94 ? page.item : null
}

/**
 * Whether that page goes before a button with that name. Not when it is only something else people call the page:
 * "invoices" is Billing, until there is a workflow with that name in front of them.
 */
function goesFirst(words: Word[], scene: Scene) {
  const page = pageCalled(words, scene)
  const said = textOf(bare(words, "page", "screen"))
  return (
    page !== null &&
    (isAdminPage(page.id) || textOf(readWords(page.label)) === said)
  )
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

/** "Choose public" and "make it public", where only one list has that. */
function chosen(words: Word[], controls: Control[]): Understanding | null {
  const said = matches(
    words,
    "(choose|select|pick|use|go with|switch to|change to|set to|make it|set it to|change it to|switch it to) (the)? {option} (option|one)?"
  )?.option
  if (!said) return null
  const labels = labelsOf(controls)
  const having = controls.flatMap(({ kind, off, options = [] }, index) => {
    const at = kind === "list" && !off ? optionNamed(rawOf(said), options) : -1
    return at < 0 ? [] : [{ field: labels[index], text: options[at] }]
  })
  return having.length === 1 ? act({ do: "fill_in", with: having[0] }) : null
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
  const called =
    names && !goesFirst(words, scene) ? calledThat(words, controls) : null
  if (called) return act(called)
  for (const reading of readings(words)) {
    const { step, target, name } = reading
    if (name && (!names || goesFirst(target, scene))) continue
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
  return names ? chosen(words, controls) : null
}

/** "Close the console" and "expand the sidebar": what the same button opens and closes, and how it is now. */
export function foldable(words: Word[], scene: Scene): Understanding | null {
  const { over = null, controls = [] } = scene.screen?.() ?? {}
  const closing = matches(
    words,
    "(close|hide|collapse|fold|fold up|shut|minimize|minimise) (the|this|my)? {name}"
  )?.name
  const opening = matches(
    words,
    "(open|open up|show|expand|unfold) (the|this|my)? {name}"
  )?.name
  const name = closing ?? opening
  // "Close the menu" is the one that is open now.
  if (!name || matches(name, WINDOW)) return null
  // "Show more" is a button of its own, whatever a menu called "More" does.
  if (findControl(nameOf(words), controls)?.exact) return null
  const said = nameOf(name)
  // "Close the run history" is the window that is called that.
  if (over && optionNamed(said, [over.title]) === 0)
    return closing
      ? act({ do: "press", with: { name: "close" } })
      : say(`“${over.title}” is already open.`)
  const found = findControl(
    said,
    controls.filter(({ open }) => open !== undefined)
  )
  if (!found || !("item" in found)) return null
  // Something else can be opened as well, like a page. Only this can be folded out.
  if (
    opening &&
    (!found.exact ||
      (!/^(expand|unfold)$/.test(words[0].text) && goesFirst(name, scene)))
  )
    return null
  const { item } = found
  const label = labelsOf(controls)[controls.indexOf(item)]
  return item.open === Boolean(opening)
    ? say(
        `“${item.name.replace(/^toggle\s+/i, "")}” is already ${opening ? "open" : "closed"}.`
      )
    : act({ do: "press", with: { name: label } })
}

const TICK = "(select|choose|pick|tick|check|keep|use|enable|turn on|switch on)"
const UNTICK =
  "(untick|uncheck|deselect|unselect|disable|turn off|switch off|remove|clear)"
const REST =
  "(all|all of)? (the|my)? (other|others|rest|remaining|everything else|every other) {what}?"
const AND = "(and|then|and then|but)?"
/** Around the names in "only select linkedin". */
const ROUND = [
  ..."i want only just select choose pick tick check keep use enable have".split(
    " "
  ),
  ...["turn on", "switch on", "the", "and", "then"],
]
const AFTER = "only alone selected ticked checked and then but on".split(" ")

/**
 * Several to tick, like the job boards of a job search: "only select LinkedIn and untick the others", "untick Shine and
 * Remotive", "tick all job boards".
 */
export function ticking(words: Word[], scene: Scene): Understanding | null {
  const boxes = (scene.screen?.().controls ?? []).filter(
    ({ kind, frame, off }) => kind === "tick box" && !frame && !off
  )
  if (boxes.length < 2) return null
  const saving = matches(
    words,
    "{first} (and|then|and then) (save|save it|save that|save this|save changes)"
  )?.first
  if (saving) {
    const first = ticking(saving, scene)
    return first?.kind === "do"
      ? {
          ...first,
          steps: [...first.steps, { do: "press", with: { name: "save" } }],
        }
      : null
  }

  /** The boxes with these names, if every one of them is there. */
  const named = (names: Word[]): Control[] | null => {
    const parts = splitList(trimWords(names, ROUND, AFTER), "and", COMMA)
    const found = parts.map((part) => {
      const match = findControl(nameOf(part), boxes)
      if (!match || !("item" in match)) return null
      // "Remote", for "Remote OK".
      const { item, exact } = match
      return exact ||
        textOf(readWords(item.name)).startsWith(`${textOf(part)} `)
        ? item
        : null
    })
    const all = found.filter((box) => box !== null)
    return all.length && all.length === found.length ? all : null
  }
  const labels = labelsOf(boxes)
  const turn = (wanted: Control[], on: boolean): Step[] =>
    wanted
      .filter((box) => Boolean(box.on) !== on)
      .map((box) => ({
        do: "fill_in",
        with: { field: labels[boxes.indexOf(box)], text: on ? "on" : "off" },
      }))
  const done = (steps: Step[]): Understanding =>
    steps.length
      ? { kind: "do", steps, sure: SURE }
      : say("It is already set like that.")

  const only =
    matches(
      words,
      `${UNTICK} {all} (except|except for|but|apart from|besides|other than) {names}`,
      `{names} ${AND} ${UNTICK} ${REST}`,
      `${UNTICK} ${REST} (and|then|and then|but) {names}`,
      `(only|just) ${TICK}? {names}`,
      `${TICK} (only|just) {names}`,
      `${TICK} {names} only`
    )?.names ?? null
  if (only) {
    const chosen = named(only)
    // The others are those in the same part of the page.
    const place = chosen?.[0].within
    if (!chosen || !place || chosen.some(({ within }) => within !== place))
      return null
    const others = boxes.filter(
      (box) => box.within === place && !chosen.includes(box)
    )
    // The ones to keep first: at least one may have to be on.
    return done([...turn(chosen, true), ...turn(others, false)])
  }

  const off = matches(words, `${UNTICK} {names}`)?.names
  const names = off ?? matches(words, `${TICK} {names}`)?.names
  if (!names) return null
  if (/^(all|everything|every)\b/.test(textOf(names))) {
    const one = boxes.every(({ within }) => within === boxes[0].within)
    return one ? done(turn(boxes, !off)) : null
  }
  const chosen = named(names)
  return chosen && done(turn(chosen, !off))
}

const LOOKS_PAGE = "/settings"
const EDITOR_PAGE = "/settings/editor"
const setting = (
  page: string,
  kind: Kind,
  name: string
): Control & { page: string } => ({ page, kind, name, within: "" })
/** What is set in Settings, and on which of its pages. It can be asked for from anywhere: "turn on snap to grid". */
export const SETTINGS = [
  setting(LOOKS_PAGE, "list", "Accent color"),
  setting(LOOKS_PAGE, "list", "Font"),
  setting(LOOKS_PAGE, "list", "Text size"),
  setting(LOOKS_PAGE, "switch", "Reduce motion"),
  setting(EDITOR_PAGE, "list", "Canvas background"),
  setting(EDITOR_PAGE, "switch", "Snap to grid"),
  setting(EDITOR_PAGE, "switch", "Show minimap"),
]
const settingsPageOf = (name: string) =>
  SETTINGS.find((one) => one.name === name)?.page ?? LOOKS_PAGE

/** Something that is in Settings, asked for from any page. */
export function inSettings(words: Word[], scene: Scene): Understanding | null {
  for (const reading of readings(words)) {
    const { step } = reading
    if (step.do !== "fill_in" || reading.name) continue
    const found = fits({ ...reading, sure: false }, SETTINGS)
    if (!found || !("item" in found)) continue
    const steps: Step[] = [
      { do: "fill_in", with: { ...step.with, field: found.item.name } },
    ]
    const page = settingsPageOf(found.item.name)
    if (scene.path !== page) steps.unshift({ do: "open_page", with: { page } })
    return { kind: "do", steps, sure: SURE }
  }
  return null
}

/**
 * Something that isn't on this page, but may be on one that is only just being opened. And what can't mean anything
 * else is tried, so Pika says that there is no such thing here. That is for an AI to find out, if there is one: it may
 * have another name.
 */
export function onPage(words: Word[], scene: Scene): Understanding | null {
  const ways = readings(words)
  // What a page that is only being opened has to choose from isn't known yet.
  const chooses =
    !scene.screen && /^(choose|select|pick|tick)$/.test(words[0].text)
  const reading = ways.find(
    ({ sure, kinds, here, name }) =>
      sure || (!scene.screen && kinds && !here) || (chooses && name)
  )
  if (reading) {
    const { step, target } = reading
    // "Click on credentials in the sidebar" is a page, said as if it were a button.
    const page =
      scene.screen && step.do === "press" ? pageCalled(target, scene) : null
    if (page) return act({ do: "open_page", with: { page: page.id } })
    const known = !scene.screen || SENDS.test(textOf(target))
    return act(step, known ? SURE : GUESS)
  }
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
const WHERE =
  "(here|in here|on this page|with this page|on this screen|in this window)"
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
  if (matches(words, "(go to|open|show|show me|take me to)? (the)? next page"))
    return act({ do: "press", with: { name: "next" } })

  if (
    matches(
      words,
      `(whats|what is|what do you see|what can you see|what do i see) on ${HERE} ${PAGE}`,
      "(what|which) (buttons|fields|options|things) are (there|here|on this page)",
      `what (else)? (can|could|do) i do ${WHERE}`,
      `what (else)? (can|could) i (press|click|click on|tap|fill in|change|choose|edit|use) ${WHERE}?`,
      "(whats|what is) (here|in here|in this window|in this menu)",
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
      "(configure|setup|edit|change|adjust|open|double click|double click on) (the|my)? {name}"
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
export function toEveryone(words: Word[], { isAdmin, canvas }: Scene) {
  const EVERYONE =
    "(all users|users|the users|my users|all my users|all the users|every user|everyone|everybody|all people|people|all members)"
  const NEWS =
    "(notification|push notification|push message|announcement|message|update|product update|news)"
  const WRITE =
    "push|send|send out|write|post|publish|make|create|add|put|give|new"
  const A = "(a|an|the|new|another|a new|some)"
  const WHATS_NEW =
    "(the)? (whats new|announcements) (page|section|tab|messages|list)?"
  const toAll = matches(
    words,
    `(${WRITE}) ${A}? ${NEWS} (to|for) ${EVERYONE} {rest}?`,
    `(send|give|write|push) ${EVERYONE} ${A}? ${NEWS} {rest}?`,
    `(notify|tell|inform|message|update) ${EVERYONE} {rest}?`,
    `(${WRITE}|update|edit|change) ${A}? ${NEWS} (in|on|under|from|to|for) ${WHATS_NEW} {rest}?`
  )
  // An admin doesn't have to say who it is for.
  const byAdmin =
    isAdmin &&
    matches(
      words,
      `(${WRITE}|update|edit|change) ${A}? (push|notification|push notification|announcement|product update)`,
      `(${WRITE}|update|edit|change) ${A}? ${NEWS} (in|on|from|under|with) (the)? admin (panel|page|section)? {rest}?`,
      `(${WRITE}|update|edit) (something|something new|anything)? (in|on|to|under)? (a|a new)? ${WHATS_NEW} {rest}?`,
      `(${WRITE}|update|edit) (a|an|the) whats new (message|post|notification|entry|item)? {rest}?`
    )
  if (!toAll && !byAdmin) return null
  // "Tell people on Telegram when it fails" is about the workflow that is open.
  const elsewhere = /\b(slack|telegram|discord|gmail|email|sms|whatsapp)\b/
  if (canvas?.length && (!isAdmin || elsewhere.test(textOf(words)))) return null
  if (!isAdmin)
    return say("Only an admin can send a message to everyone.", GUESS)
  const steps: Step[] = [
    { do: "open_page", with: { page: "/admin/announcements" } },
    { do: "look", with: {} },
  ]
  return { kind: "do", steps, sure: GUESS } satisfies Understanding
}
