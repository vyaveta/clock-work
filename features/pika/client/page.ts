/**
 * The page as a person uses it: what is on it, by name, and pressing it and filling it in. What may be done is decided
 * elsewhere (lib/caution.ts, client/hands.ts); here is only how. The app's lists, menus and tabs come from Radix, which
 * waits for a real mouse or for keys, so those are worked with keys.
 */
import type { Care } from "../lib/caution"
import { takeDate } from "../lib/phrases"
import {
  optionNamed,
  type Change,
  type Control,
  type Kind,
  type Screen,
} from "../lib/screen"
import { readWords, toNumber } from "../lib/text"
import { makeWayFor } from "./panel"

/** With where it is on the page. */
export type Found = Control & {
  element: HTMLElement
  /** The buttons of a list that is a row of them, in the order of its options. */
  choices?: HTMLElement[]
  /** Why it can't be used now, where the page says so. */
  why?: string
}
export type Seen = Omit<Screen, "controls"> & { controls: Found[] }

/**
 * What a part of the page can say about itself, with `data-pika`. More than one goes too: `data-pika="private ask"`.
 * - hidden: Pika doesn't see it. Its own panel, say.
 * - frame: it is around every page, like the header.
 * - private: names and details, of people above all, which an AI isn't told about.
 * - secret: a key, for one. Not even read out when the person asks for it.
 * - free, ask, never, theirs: what Pika may do with it. See lib/caution.ts.
 */
type Mark = "hidden" | "frame" | "private" | "secret" | Care
const marked = (mark: Mark) => `[data-pika~="${mark}"]`
/** The careful ones first, for a part that says more than one. */
const CARES: Care[] = ["never", "theirs", "ask", "free"]

const MINE = marked("hidden")
const FRAME = `${marked("frame")}, [data-slot="sidebar"], [data-slot="sidebar-trigger"]`
const PRIVATE = marked("private")

const CONTROLS = [
  "a[href]",
  "button",
  "input",
  "textarea",
  "select",
  "summary",
  ...[
    "button",
    "tab",
    "menuitem",
    "menuitemcheckbox",
    "menuitemradio",
    "option",
    "switch",
    "checkbox",
    "radio",
    "slider",
  ].map((role) => `[role="${role}"]`),
].join(", ")

const LABELS = 'label, [data-slot$="-label"]'
const HEADINGS =
  'h1, h2, h3, h4, h5, h6, legend, th, [role="heading"], [data-slot$="-title"]'
const TITLES = `${HEADINGS}, ${LABELS}`
const ASKS = '[role="alertdialog"]'
const DIALOGS = `[role="dialog"], ${ASKS}`
const MENUS = '[role="menu"], [role="listbox"]'
/** Parts of a page that are one of several, and say with their first words which one. */
const ITEMS =
  'li, tr, article, [role="row"], [data-slot="card"], [data-slot="item"]'
/** Parts of a page that are about one thing. */
const PARTS = `${ITEMS}, fieldset, form, section, ${DIALOGS}, [role="group"][aria-label]`

/** Was closed, and is only still fading away. In a tab that isn't in view it doesn't get any further than that. */
const CLOSING = `:is(${DIALOGS}, ${MENUS})[data-state="closed"]`
const OPEN = `:is(${DIALOGS}, ${MENUS})[data-state="open"]`

/** What can't be used now. A window that is open hides all that is behind it, until it has faded away. */
const away = () =>
  `${MINE}, ${CLOSING}, [inert], [aria-hidden="true"]${document.querySelector(OPEN) ? "" : ":not([data-aria-hidden])"}`

const squeeze = (text: string | null | undefined) =>
  (text ?? "").replace(/\s+/g, " ").trim()

/** Long names are cut, so they can be read out, and copied by an AI. */
function cut(text: string, most: number) {
  if (text.length <= most) return text
  const part = text.slice(0, most)
  return `${part.slice(0, Math.max(part.lastIndexOf(" "), most - 20)).trimEnd()}…`
}

/** Nothing in it is what something is called: icons, and the initials in place of someone's picture. */
const PICTURE = '[data-slot="avatar"]'
const DECORATION = `[aria-hidden="true"], ${PICTURE}`

const visible = (element: Element) =>
  element.getClientRects().length > 0 &&
  getComputedStyle(element).visibility !== "hidden"

const byIds = (ids: string | null) =>
  squeeze(
    ids
      ?.split(/\s+/)
      .map((id) => document.getElementById(id)?.textContent)
      .join(" ")
  )

/** The name the page gives it for screen readers. */
const labelled = (element: Element) =>
  byIds(element.getAttribute("aria-labelledby")) ||
  squeeze(element.getAttribute("aria-label"))

/** The first line of text in it, without a badge or a number that is beside it. */
function firstLine(element: HTMLElement) {
  const pictures = [...element.querySelectorAll<HTMLElement>(PICTURE)]
  const initials = new Set(pictures.map((one) => squeeze(one.innerText)))
  const lines = element.innerText
    .split("\n")
    .map((line) => squeeze(line).replace(/^[\s,;:·•|–—-]+/, ""))
    .filter((line) => line && !initials.has(line))
  return lines.find((line) => /\p{L}{2}/u.test(line)) ?? lines[0] ?? ""
}

/** The words on it. A card has a lot of them: then it is its title, or the first line. */
const wordsOn = (element: HTMLElement) =>
  firstLine(element.querySelector<HTMLElement>(TITLES) ?? element)

/** "Text to review", where the label goes on with "You can edit it before approving." */
const firstSentence = (text: string) =>
  /^([^(]{3,}?)\.\s+\p{Lu}/u.exec(text)?.[1] ?? text

/** The text right before it, where nothing says that it is its label. */
function before(element: HTMLElement) {
  let at: Element | null = element
  for (let up = 0; at && up < 3; up++, at = at.parentElement) {
    const last = at.previousElementSibling
    if (
      !(last instanceof HTMLElement) ||
      last.matches(CONTROLS) ||
      last.querySelector(CONTROLS)
    )
      continue
    const text = wordsOn(last)
    if (text && text.length <= 60) return text
  }
  return ""
}

const isField = (
  element: Element
): element is HTMLInputElement | HTMLTextAreaElement =>
  element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement

function kindOf(element: HTMLElement): Kind | null {
  const role = element.getAttribute("role")
  if (element instanceof HTMLInputElement)
    switch (element.type) {
      case "hidden":
        return null
      case "file":
        return "file"
      case "checkbox":
        return role === "switch" ? "switch" : "tick box"
      case "radio":
        return "choice"
      case "range":
        return "slider"
      case "button":
      case "submit":
      case "reset":
      case "image":
        return "button"
      default:
        return "field"
    }
  if (element instanceof HTMLTextAreaElement) return "field"
  if (element instanceof HTMLSelectElement) return "list"
  switch (role) {
    case "combobox":
      return "list"
    case "tab":
      return "tab"
    case "menuitem":
    case "menuitemcheckbox":
    case "menuitemradio":
    case "option":
      return "menu item"
    case "radio":
      return "choice"
    case "switch":
      return "switch"
    case "checkbox":
      return "tick box"
    case "slider":
      return "slider"
  }
  return element instanceof HTMLAnchorElement ? "link" : "button"
}

/** What these are called stands beside them, and not on them. */
const NAMED_FROM_OUTSIDE: ReadonlySet<Kind> = new Set<Kind>([
  "field",
  "list",
  "switch",
  "tick box",
  "choice",
  "slider",
  "file",
])

function nameOf(element: HTMLElement, kind: Kind): string {
  const said = labelled(element)
  if (said) return said
  const [label] = (element as HTMLInputElement).labels ?? []
  const title = squeeze(element.getAttribute("title"))
  if (NAMED_FROM_OUTSIDE.has(kind))
    return firstSentence(
      (label && wordsOn(label)) ||
        // A list shows what it is set to. The others can have their name on them, like a card to tick.
        (kind !== "list" && !isField(element) && wordsOn(element)) ||
        title ||
        (isField(element) && squeeze(element.placeholder)) ||
        before(element) ||
        (kind === "list" ? wordsOn(element) : "")
    )
  const words = wordsOn(element)
  return (
    // Only a number is on it: "3", with a star. Then its title says what it does.
    (/^\p{L}/u.test(words) && words) ||
    title ||
    words ||
    squeeze(element.querySelector("img[alt]")?.getAttribute("alt")) ||
    (element as HTMLInputElement).value ||
    ""
  )
}

/** Whether it is on, open or chosen. Undefined: it is nothing that can be. */
function isOn(element: HTMLElement): boolean | undefined {
  if (
    element instanceof HTMLInputElement &&
    /^(checkbox|radio)$/.test(element.type)
  )
    return element.checked
  const state =
    element.getAttribute("aria-checked") ??
    element.getAttribute("aria-pressed") ??
    element.getAttribute("aria-selected") ??
    element.getAttribute("aria-current")
  return state === null ? undefined : state !== "false"
}

/** Whether what it opens shows now. Undefined: it opens nothing, or doesn't say. */
export function isOpen(element: HTMLElement): boolean | undefined {
  const state = element.getAttribute("aria-expanded")
  return state === null ? undefined : state === "true"
}

const SECRETS =
  /\b(password|passcode|passphrase|secret|api key|access token|private key|one[- ]time code|connection (url|string))\b/i

const isSecret = (element: HTMLElement, name: string) =>
  isField(element) &&
  (element.type === "password" ||
    /password|one-time-code|^cc-/.test(element.autocomplete) ||
    SECRETS.test(name) ||
    element.closest(marked("secret")) !== null)

/** Somewhere else than in the app: another site, another tab, a download, an email program. */
const leavesApp = (element: HTMLElement) =>
  element instanceof HTMLAnchorElement &&
  (element.origin !== window.location.origin ||
    element.hasAttribute("download") ||
    (element.target !== "" && element.target !== "_self"))

/** What Pika has put in fields, so it can be told apart from what the person wrote. */
const written = new WeakMap<Element, string>()
/** The last of them. */
let typed: Element | null = null

function controlOf(element: HTMLElement, kind: Kind, name: string): Found {
  const marks = element
    .closest(CARES.map(marked).join(", "))
    ?.getAttribute("data-pika")
    ?.split(/\s+/)
  const answer = element.closest(ASKS) ? element.dataset.slot : null
  const popup = element.getAttribute("aria-haspopup")
  const control: Found = {
    element,
    kind,
    name: cut(name, 70),
    within: "",
    frame: element.closest(FRAME) !== null,
    off:
      element.matches(":disabled") ||
      element.getAttribute("aria-disabled") === "true",
    on: isOn(element),
    open: kind === "list" || kind === "field" ? undefined : isOpen(element),
    personal: element.closest(PRIVATE) !== null,
    mark: CARES.find((care) => marks?.includes(care)),
    red: element.dataset.variant === "destructive",
    submits:
      element instanceof HTMLButtonElement &&
      element.type === "submit" &&
      element.form !== null,
    opens:
      kind !== "list" &&
      ((popup !== null && popup !== "false") ||
        element.hasAttribute("aria-expanded") ||
        element.localName === "summary"),
    inForm: element.closest(`form, ${DIALOGS}`) !== null,
    answers:
      answer === "alert-dialog-action"
        ? "yes"
        : answer === "alert-dialog-cancel"
          ? "no"
          : undefined,
    leaves: leavesApp(element),
  }
  const title = squeeze(element.getAttribute("title"))
  if (control.off && title !== name) control.why = title
  if (isField(element) && kind === "field") {
    const { value } = element
    control.secret = isSecret(element, name)
    control.filled = value.trim() !== ""
    if (value && written.get(element) === value) control.wrote = value
  }
  if (kind === "list") {
    if (element instanceof HTMLSelectElement) {
      control.value = squeeze(element.selectedOptions[0]?.text)
      control.options = [...element.options].map(({ text }) => squeeze(text))
    }
    // The name of a saved key, say. That there is a list for it is all that is told.
    else if (!element.querySelector(PRIVATE))
      control.value = cut(wordsOn(element), 60)
  }
  return control
}

/** A few to choose one from are also one list: "Type", with "Pictures" and "Videos" in it. */
function groupsOf(choices: Found[]): Found[] {
  const groups = new Map<HTMLElement, Found[]>()
  for (const choice of choices) {
    const box =
      choice.element.closest<HTMLElement>('[role="radiogroup"]') ??
      choice.element.closest<HTMLElement>(
        '[role="group"]:not([data-slot="field"]), fieldset'
      )
    const name =
      box &&
      (labelled(box) ||
        squeeze(box.querySelector("legend")?.textContent) ||
        before(box))
    if (!name) continue
    choice.within = cut(name, 50)
    groups.set(box, [...(groups.get(box) ?? []), choice])
  }
  return [...groups].map(([element, items]) => ({
    ...items[0],
    element,
    choices: items.map((item) => item.element),
    kind: "list",
    name: items[0].within,
    within: "",
    on: undefined,
    off: items.every((item) => item.off),
    value: items.find((item) => item.on)?.name,
    options: items.map((item) => item.name),
  }))
}

/** The pieces of text in a part of the page that can be seen, without what is typed in fields. */
function* textsIn(root: Element, without = "") {
  const skip = ["textarea, select", without].filter(Boolean).join(", ")
  const nodes = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  while (nodes.nextNode()) {
    const { currentNode: node } = nodes
    const { parentElement: around, textContent: text } = node
    if (text?.trim() && around && !around.closest(skip) && visible(around))
      yield { node, around, text }
  }
}

/**
 * What a part of the page is about: its title, or the first words in it that aren't on the control itself. With `any`,
 * the name of a field counts too.
 */
function titleOf(
  box: Element,
  { element, name }: Found,
  any: boolean
): { text: string; from: Element } | null {
  const said = labelled(box)
  if (said) return { text: said, from: box }
  const other = (text: string) =>
    /\p{L}{2}|\d/u.test(text) && cut(text, 70) !== name
  for (const title of box.querySelectorAll<HTMLElement>(
    any ? TITLES : HEADINGS
  )) {
    const text = firstLine(title)
    if (!element.contains(title) && !title.contains(element) && other(text))
      return { text, from: title }
  }
  // The first words in a form say nothing about the button at its end.
  if (!any && !box.matches(ITEMS)) return null
  const without = any ? DECORATION : `${DECORATION}, ${LABELS}`
  for (const { around, text } of textsIn(box, without)) {
    if (element.contains(around)) continue
    // One line can be in pieces: "No key is called", and what was looked for.
    const line = squeeze(around.contains(element) ? text : around.textContent)
    if (other(line)) return { text: line, from: around }
  }
  return null
}

/**
 * What each belongs to. For one of several with the same name that is the biggest part of the page around it without
 * another of them, which is its row or its card, whatever that is made of.
 */
function placeAll(controls: Found[]) {
  const alike = (nameOf: (control: Found) => string) => {
    const groups = new Map<string, Found[]>()
    for (const control of controls) {
      const name = nameOf(control).toLowerCase()
      groups.set(name, [...(groups.get(name) ?? []), control])
    }
    return (control: Found) =>
      groups
        .get(nameOf(control).toLowerCase())!
        .filter(({ element }) => element !== control.element)
  }
  const place = (control: Found, box: Element, any = false) => {
    const title = titleOf(box, control, any)
    const text = title && cut(title.text, 50)
    if (!text || text === control.within) return
    control.within = [control.within, text].filter(Boolean).join(", ")
    control.belongsToSomeone ||= title.from.closest(PRIVATE) !== null
  }
  /** By the biggest part of the page around it that has none of the others in it. */
  const placeAmong = (control: Found, others: Found[]) => {
    let box: Element = control.element
    while (
      box.parentElement &&
      !others.some(({ element }) => box.parentElement!.contains(element))
    )
      box = box.parentElement
    place(control, box, true)
  }

  const twins = alike(({ name }) => name)
  for (const control of controls) {
    if (control.within || control.kind === "choice") continue
    const others = twins(control)
    if (others.length) {
      placeAmong(control, others)
      continue
    }
    let box: Element = control.element
    for (let up = 0; up < 3 && !control.within; up++) {
      const next = box.parentElement?.closest(PARTS)
      if (!next) break
      box = next
      place(control, box)
    }
  }
  // "No limit" can be in a row "Per day" twice: one for free accounts, and one for paid ones.
  const stillTwins = alike(({ name, within }) => `${name}\n${within}`)
  for (const control of controls) {
    if (!control.within || control.kind === "choice") continue
    const others = stillTwins(control)
    if (others.length) placeAmong(control, others)
  }
}

/** The ones of these that can be seen and used now. */
function inUse<E extends Element = HTMLElement>(
  selector: string,
  without = away()
) {
  return [...document.querySelectorAll<E>(selector)].filter(
    (element) => !element.closest(without) && visible(element)
  )
}

/** The windows, menus and lists that are open. The one on top comes last. */
const openNow = () => inUse(`${DIALOGS}, ${MENUS}`)

/** The window, menu or list that has to be dealt with before anything behind it. */
export const topWindow = (): HTMLElement | null =>
  // Only what is on top can be clicked: this is how Radix sees to it. Some menus leave the page as it is.
  document.body.style.pointerEvents === "none"
    ? (openNow().at(-1) ?? null)
    : null

function aboutWindow(element: HTMLElement) {
  const title = element.querySelector<HTMLElement>(HEADINGS)
  return {
    title: cut(labelled(element) || (title ? firstLine(title) : ""), 160),
    text: byIds(element.getAttribute("aria-describedby")),
  }
}

/** The page itself, without the header above it. */
const pagePart = () =>
  document.querySelector<HTMLElement>("main main") ??
  document.querySelector<HTMLElement>("main") ??
  document.body

/** Which one is open, where a part of the app has pages of its own: "What's new", in "Admin". */
function pageWithin() {
  const link = [...pagePart().querySelectorAll('a[aria-current="page"]')].find(
    visible
  )
  // Without the number that can be beside it.
  const { text = "" } = (link && textsIn(link).next().value) || {}
  return /\p{L}{2}/u.test(text) ? squeeze(text) : ""
}

/** The last of the names in the header. A workflow has its own only there. */
const nameInHeader = () =>
  [
    ...document.querySelectorAll<HTMLElement>(
      'header [data-slot="breadcrumb-item"]'
    ),
  ]
    .filter(visible)
    .map(({ innerText }) => squeeze(innerText))
    .at(-1)

export function pageTitle() {
  const title = pagePart().querySelector<HTMLElement>("h1")
  const name =
    (title && visible(title) && firstLine(title)) ||
    nameInHeader() ||
    document.title.split(" · ")[0]
  const within = pageWithin()
  return cut(within && within !== name ? `${name}: ${within}` : name, 100)
}

/** What the page says is wrong. */
const problemsNow = () => [
  ...new Set(
    inUse('[role="alert"], [data-slot="field-error"]', `${away()}, ${PRIVATE}`)
      .map((element) => cut(squeeze(element.innerText), 200))
      .filter(Boolean)
  ),
]

/** In the settings of a step: an AI learns which fields it has, and not how they are set. */
const inStepSettings = (over: Element | null) =>
  over !== null && /^\/workflows\/./.test(window.location.pathname)

/** Everything on the screen that can be used, by the names on it. */
export function readScreen(): Seen {
  const over = topWindow()
  const controls: Found[] = []
  for (const element of inUse(CONTROLS)) {
    const kind = kindOf(element)
    if (!kind) continue
    // For screen readers only, like "Skip to content". A field that is drawn some other way is one to use.
    if (
      (kind === "link" || kind === "button") &&
      element.getBoundingClientRect().width < 2
    )
      continue
    const name = nameOf(element, kind)
    if (name) controls.push(controlOf(element, kind, name))
  }
  controls.push(...groupsOf(controls.filter(({ kind }) => kind === "choice")))
  placeAll(controls)
  // On a phone the sidebar is a window over the page, and then it is what there is to press.
  if (over) for (const control of controls) control.frame = false
  return {
    title: pageTitle(),
    over: over && aboutWindow(over),
    settings: inStepSettings(over),
    controls,
    problems: problemsNow(),
  }
}

/** The text on the page, or in the window over it. Without what is typed in fields, and without keys. */
export function pageText(): string {
  const root = topWindow() ?? pagePart()
  const lines: string[] = []
  let block: Element | null = null
  for (const { around, text } of textsIn(
    root,
    `${away()}, ${marked("secret")}`
  )) {
    let box: Element = around
    while (
      box !== root &&
      box.parentElement &&
      /^(inline|contents)/.test(getComputedStyle(box).display)
    )
      box = box.parentElement
    if (box === block) lines[lines.length - 1] += text
    else lines.push(text)
    block = box
  }
  return lines.map(squeeze).filter(Boolean).join("\n")
}

/** Whether what `pageText` reads has names and details in it that an AI isn't told about. */
export const hasPrivate = () =>
  [...(topWindow() ?? pagePart()).querySelectorAll(PRIVATE)].some(visible)

export const valueIn = ({ element }: Found) =>
  isField(element) ? element.value : ""

/* Waiting for the page. */

export type Watch = {
  /** Something is being loaded or saved. */
  busy: () => boolean
  signal?: AbortSignal
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
export const pauseFor = pause

const LOADING =
  '[aria-busy="true"], [data-slot="skeleton"], [data-slot="spinner"], .animate-spin'
const loadingNow = () => inUse<Element>(LOADING)

const LONGEST_MS = 9_000
/** How long something may take to start: a page that is fetched before anything moves, for one. */
const START_MS = 1_200
const QUIET_MS = 280
/** What was saved may still open a page. */
const QUIET_AFTER_WORK_MS = 650
/** The longest that a window that was closed is waited for, as the cursor goes somewhere else once it is gone. */
const FADE_MS = 700

/** Whether something on the page changed, apart from Pika itself. */
const changed = ({ target, addedNodes, removedNodes }: MutationRecord) => {
  if (target instanceof Element && target.closest(MINE)) return false
  const nodes = [...addedNodes, ...removedNodes]
  return (
    !nodes.length ||
    nodes.some((node) => !(node instanceof Element && node.matches(MINE)))
  )
}

/**
 * Waits until nothing moves on the page any more and nothing new is loading. `patient`: it may take a moment before
 * anything happens at all.
 */
export async function settled(
  { busy, signal }: Watch,
  { patient = false, quiet = QUIET_MS, loading = new Set<Element>() } = {}
) {
  const began = Date.now()
  let last = began
  let moved = false
  let worked = false
  const observer = new MutationObserver((changes) => {
    if (!changes.some(changed)) return
    moved = true
    last = Date.now()
  })
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: [
      "aria-checked",
      "aria-expanded",
      "aria-invalid",
      "aria-pressed",
      "aria-selected",
      "data-state",
      "disabled",
    ],
  })
  try {
    while (!signal?.aborted && Date.now() - began < LONGEST_MS) {
      await pause(40)
      // What was turning before may go on for long: a workflow that runs, say.
      if (busy() || loadingNow().some((element) => !loading.has(element))) {
        worked = true
        last = Date.now()
      }
      if (Date.now() - began < FADE_MS && document.querySelector(CLOSING))
        last = Date.now()
      if (Date.now() - last < (worked ? QUIET_AFTER_WORK_MS : quiet)) continue
      if (patient && !moved && !worked && Date.now() - began < START_MS)
        continue
      return
    }
  } finally {
    observer.disconnect()
  }
}

/** What is drawn in the place of a page, or of a part of it, until that is there. */
const TO_COME = '[aria-busy="true"], [data-slot="skeleton"]'
/** The longest that is waited for it before Pika makes do with what there is. */
const TO_COME_MS = 8_000

export const isLoading = () => inUse<Element>(TO_COME).length > 0

/** Waits for what is still being loaded on the page. False: all of it was there already. */
export async function loaded(signal?: AbortSignal) {
  if (!isLoading()) return false
  const until = Date.now() + TO_COME_MS
  while (isLoading() && Date.now() < until && !signal?.aborted) await pause(60)
  return true
}

/**
 * Waits for a page that has been asked for, as it may take a while to come. `over`: the window that was open before.
 * Another one is a question about leaving, and that has to be answered first.
 */
export async function arrived(
  from: string,
  watch: Watch,
  over: HTMLElement | null = topWindow()
) {
  const until = Date.now() + 15_000
  while (
    window.location.pathname === from &&
    (topWindow() ?? over) === over &&
    Date.now() < until &&
    !watch.signal?.aborted
  )
    await pause(50)
  await settled(watch)
}

/** Resolves once something is gone from the page. */
export const gone = (element: Element) =>
  new Promise<void>((resolve) => {
    const observer = new MutationObserver(() => check())
    const check = () => {
      if (
        element.isConnected &&
        element.getAttribute("data-state") !== "closed"
      )
        return
      observer.disconnect()
      resolve()
    }
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-state"],
    })
    check()
  })

const toasts = () => [
  ...document.querySelectorAll<HTMLElement>("[data-sonner-toast]"),
]

const toastText = (toast: HTMLElement) =>
  ["[data-title]", "[data-description]"]
    .map((part) => squeeze(toast.querySelector(part)?.textContent))
    .filter(Boolean)
    .join(". ")

/** The app's own question, and what its buttons say. */
function askedIn(element: HTMLElement) {
  if (!element.matches(ASKS)) return null
  const names = (slot: string) =>
    [...element.querySelectorAll<HTMLElement>(`[data-slot="${slot}"]`)]
      // Red is for what can't be undone, and Pika doesn't do that.
      .filter(({ dataset }) => dataset.variant !== "destructive")
      .map((button) => cut(nameOf(button, "button"), 70))
  return {
    yes: names("alert-dialog-action"),
    no: names("alert-dialog-cancel")[0] ?? null,
  }
}

/** What the page does by itself now, after something that wasn't a button on it. */
export const whatFollows = (watch: Watch) =>
  doing(() => {}, watch, { patient: true })

export type Did = Change & {
  /** The window that has opened, to know when it is gone. */
  opened: HTMLElement | null
}

/** Does something, and tells what is different after it. */
async function doing(
  act: () => unknown,
  watch: Watch,
  {
    patient = false,
    leads = false,
    quiet,
  }: { patient?: boolean; leads?: boolean; quiet?: number } = {}
): Promise<Did> {
  const { pathname } = window.location
  const over = topWindow()
  const before = new Set(openNow())
  const shown = new Set(toasts())
  const wrong = new Set(problemsNow())
  const loading = new Set(loadingNow())

  await act()
  if (leads) await arrived(pathname, watch, over)
  else await settled(watch, { patient, quiet, loading })

  const opened = openNow().findLast((element) => !before.has(element)) ?? null
  const isMenu = opened?.matches(MENUS)
  const about = opened && !isMenu ? aboutWindow(opened) : null
  return {
    page: window.location.pathname === pathname ? null : pageTitle(),
    window:
      // A few choices that fold out beside a button have no name, and there is nothing to say about them.
      opened && about && (about.title || opened === topWindow())
        ? { ...about, asks: askedIn(opened) }
        : null,
    menu:
      opened && isMenu
        ? readScreen()
            .controls.filter(
              ({ kind, element }) =>
                kind === "menu item" && opened.contains(element)
            )
            .map(({ name }) => name)
        : [],
    messages: toasts()
      .filter((toast) => !shown.has(toast))
      .map(toastText)
      .filter(Boolean),
    problems: problemsNow().filter((problem) => !wrong.has(problem)),
    opened,
  }
}

/* Showing what is meant. */

const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

/** Whether something lies over it, other than Pika itself: scrolling gets it out from under that. */
function covered(element: HTMLElement) {
  const { left, top, width, height } = element.getBoundingClientRect()
  const there = document.elementFromPoint(left + width / 2, top + height / 2)
  return (
    there !== null &&
    !element.contains(there) &&
    !there.contains(element) &&
    !there.closest(MINE)
  )
}

/** Draws a ring around something for a moment, so it can be seen what Pika uses, or means. */
function pointAt(element: HTMLElement, ms: number) {
  const box = element.getBoundingClientRect()
  if (
    box.top < 60 ||
    box.bottom > window.innerHeight - 20 ||
    box.left < 0 ||
    box.right > window.innerWidth ||
    covered(element)
  )
    element.scrollIntoView({ block: "center", inline: "nearest" })
  document.querySelector(".pika-point")?.remove()
  const ring = document.createElement("div")
  ring.className = "pika-point"
  ring.setAttribute("aria-hidden", "true")
  ring.dataset.pika = "hidden"
  document.body.append(ring)
  const until = Date.now() + ms
  const follow = () => {
    if (!ring.isConnected) return
    if (!element.isConnected || Date.now() > until) return ring.remove()
    const { top, left, width, height } = element.getBoundingClientRect()
    Object.assign(ring.style, {
      top: `${top - 4}px`,
      left: `${left - 4}px`,
      width: `${width + 8}px`,
      height: `${height + 8}px`,
    })
    requestAnimationFrame(follow)
  }
  follow()
}

/** Marks something the person has to see, to press it or to answer a question about it. */
export function mark(element: HTMLElement) {
  pointAt(element, 4_000)
  makeWayFor(element)
}

const SHOWN_MS = 340

/** Long enough to see where it is, before something is done with it. */
async function show(element: HTMLElement) {
  pointAt(element, SHOWN_MS + 350)
  await pause(calm() ? 100 : SHOWN_MS)
}

/** Gives the cursor back to what the person is typing to Pika, when the page has taken it. */
async function keepingFocus<T>(work: () => Promise<T>): Promise<T> {
  const had = document.activeElement
  const result = await work()
  if (
    had instanceof HTMLElement &&
    had.closest(MINE) &&
    had.isConnected &&
    document.activeElement !== had &&
    window.matchMedia("(pointer: fine)").matches
  )
    had.focus({ preventScroll: true })
  return result
}

/* Using it. */

const key = (element: HTMLElement, name: string) =>
  element.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: name,
      code: name,
      bubbles: true,
      cancelable: true,
    })
  )

/** Radix's lists and menus open with a key, and its options are chosen with one. All others take a click. */
const TAKES_KEYS =
  '[data-slot="select-trigger"], [data-slot="select-item"], [aria-haspopup="menu"]:not([role="menuitem"])'

function activate(element: HTMLElement) {
  if (element.matches(TAKES_KEYS)) return void key(element, "Enter")
  if (element.getAttribute("role") === "tab")
    element.dispatchEvent(
      new MouseEvent("mousedown", { bubbles: true, cancelable: true })
    )
  element.click()
}

/** Whether it is a link to another page of the app. */
const leadsAway = (element: HTMLElement) =>
  element instanceof HTMLAnchorElement &&
  !leavesApp(element) &&
  element.pathname !== window.location.pathname

/** Presses it, the way a person would. */
export async function pressControl({ element, kind }: Found, watch: Watch) {
  if (kind === "field" || kind === "slider") {
    await show(element)
    return doing(() => element.focus(), watch)
  }
  return keepingFocus(async () => {
    await show(element)
    return doing(() => activate(element), watch, {
      patient: true,
      leads: leadsAway(element),
    })
  })
}

/** The first field that has to be filled in before a form can be sent, as the browser sees it. */
export function missingIn({ element, submits }: Found) {
  if (!submits || !(element instanceof HTMLButtonElement)) return null
  const { form } = element
  if (!form || form.noValidate || element.formNoValidate) return null
  const field = [...form.elements].find(
    (item): item is HTMLInputElement =>
      item instanceof HTMLElement && item.matches(":invalid:not(fieldset)")
  )
  if (!field) return null
  const kind = kindOf(field)
  return {
    element: field as HTMLElement,
    name: (kind && nameOf(field, kind)) || "A field",
    says: field.validationMessage,
  }
}

/** What a list has to choose from. */
export type Options = {
  options: string[]
  /** An AI isn't told about them. */
  personal: boolean
}

export type Filled =
  | { change: Did }
  | { problem: string }
  /** It has no such option. These are the ones there are. */
  | Options

/** React only notices a value that is set the way the browser sets it. */
function setValue(
  field: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  value: string
) {
  Object.getOwnPropertyDescriptor(
    Object.getPrototypeOf(field),
    "value"
  )!.set!.call(field, value)
  field.dispatchEvent(new Event("input", { bubbles: true }))
  field.dispatchEvent(new Event("change", { bubbles: true }))
}

const EXAMPLES: Partial<Record<string, string>> = {
  date: "a date, like 2026-12-31",
  time: "a time, like 09:30",
  "datetime-local": "a date and time, like 2026-12-31T09:30",
  month: "a month, like 2026-12",
  number: "a number",
}

/** What is wrong with putting this in a field, if anything. */
function refuses(
  field: HTMLInputElement | HTMLTextAreaElement,
  name: string,
  text: string
): string | null {
  if (field.readOnly) return `“${name}” can't be changed.`
  if (field.maxLength >= 0 && text.length > field.maxLength)
    return `“${name}” has room for ${field.maxLength} characters, and that is ${text.length}.`
  if (field instanceof HTMLInputElement && field.type === "number" && text) {
    const number = Number(text)
    const { min, max } = field
    if (Number.isNaN(number)) return `“${name}” takes a number.`
    if (
      (min !== "" && number < Number(min)) ||
      (max !== "" && number > Number(max))
    )
      return `“${name}” takes a number${min === "" ? ` up to ${max}` : max === "" ? ` from ${min} up` : ` from ${min} to ${max}`}.`
  }
  return null
}

/** How a field takes what was said: "30" for "30 minutes", and 2027-01-05 for "January 5". */
function tidyFor(
  field: HTMLInputElement | HTMLTextAreaElement,
  text: string
): string {
  if (field.type === "number") {
    const number = toNumber(readWords(text)) ?? parseFloat(text)
    return Number.isNaN(number) ? text : String(number)
  }
  if (field.type === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    const now = new Date()
    const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
      .map((part) => String(part).padStart(2, "0"))
      .join("-")
    return takeDate(readWords(text), today)?.value ?? text
  }
  return text
}

const ON = /^(on|yes|true|enabled?|check(ed)?|tick(ed)?)$/i
const OFF = /^(off|no|false|disabled?|uncheck(ed)?|untick(ed)?)$/i

/** Chooses an option by its name. When there is no such option: the ones there are. */
async function chooseFrom(
  { element, options, choices, personal = false }: Found,
  text: string
): Promise<Options | null> {
  if (options) {
    const at = optionNamed(text, options)
    if (at < 0) return { options, personal }
    if (element instanceof HTMLSelectElement)
      setValue(element, element.options[at].value)
    else choices?.[at].click()
    return null
  }
  activate(element)
  let items: HTMLElement[] = []
  for (let wait = 0; wait < 20 && !items.length; wait++) {
    await pause(50)
    items = inUse('[role="listbox"] [role="option"]')
  }
  const names = items.map(wordsOn)
  const at = optionNamed(text, names)
  if (at >= 0) {
    activate(items[at])
    return null
  }
  const { activeElement: focused } = document
  key(focused instanceof HTMLElement ? focused : element, "Escape")
  await pause(150)
  return {
    options: names,
    personal: personal || items.some((item) => item.closest(PRIVATE) !== null),
  }
}

/** Moves a slider with keys, as Radix's only listens to those. */
async function slideTo(element: HTMLElement, wanted: number) {
  if (element instanceof HTMLInputElement)
    return setValue(element, String(wanted))
  const now = () => Number(element.getAttribute("aria-valuenow"))
  element.focus({ preventScroll: true })
  for (let moves = 0; moves < 200 && now() !== wanted; moves++) {
    const at = now()
    const up = at < wanted
    key(element, up ? "ArrowRight" : "ArrowLeft")
    await pause(10)
    // As close as its steps allow.
    if (now() === at || now() < wanted !== up) return
  }
}

/** What is typed is on the page at once, so there is less to wait for. */
const TYPED = { quiet: 120 }

/** Puts text in a field, chooses from a list, or turns something on or off. */
export const fillControl = (
  control: Found,
  text: string,
  watch: Watch
): Promise<Filled> =>
  keepingFocus(async () => {
    const { element, kind, name } = control
    if (isField(element) && kind === "field") {
      const wanted = tidyFor(element, text)
      const problem = refuses(element, name, wanted)
      if (problem) return { problem }
      await show(element)
      const change = await doing(
        () => {
          // As if the cursor went in and out: some fields only take what is in them then.
          element.dispatchEvent(new FocusEvent("focusin", { bubbles: true }))
          setValue(element, wanted)
          element.dispatchEvent(new FocusEvent("focusout", { bubbles: true }))
        },
        watch,
        TYPED
      )
      const example = EXAMPLES[element.type]
      if (wanted && !element.value && example)
        return { problem: `“${name}” takes ${example}.` }
      written.set(element, element.value)
      typed = element
      return { change }
    }
    if (kind === "list") {
      await show(element)
      let without: Options | null = null
      const change = await doing(async () => {
        without = await chooseFrom(control, text)
      }, watch)
      return without ?? { change }
    }
    if (kind === "slider") {
      const wanted = toNumber(readWords(text)) ?? parseFloat(text)
      if (Number.isNaN(wanted)) return { problem: `“${name}” takes a number.` }
      await show(element)
      return { change: await doing(() => slideTo(element, wanted), watch) }
    }
    const on = ON.test(text) ? true : OFF.test(text) ? false : null
    if (on === null) return { problem: `“${name}” can only be on or off.` }
    await show(element)
    return {
      change: await doing(() => {
        if (isOn(element) !== on) element.click()
      }, watch),
    }
  })

/** What Enter would press: the button that sends the form something was typed in last, or the only one there is. */
export function sendingButton(controls: Found[]): Found | undefined {
  const formOf = ({ element }: Found) =>
    element instanceof HTMLButtonElement && element.type === "submit"
      ? element.form
      : null
  const sending = controls.filter(
    (control) => !control.frame && formOf(control)
  )
  const last = typed?.isConnected ? typed.closest("form") : null
  return (
    sending.find((control) => formOf(control) === last) ??
    (sending.length === 1 ? sending[0] : undefined)
  )
}

/** Opens the settings of a step on the canvas, as a double click on it does. */
export async function openStepSettings(
  id: string,
  watch: Watch
): Promise<Did | null> {
  const step = document
    .querySelector(`.react-flow__node[data-id="${CSS.escape(id)}"]`)
    ?.querySelector<HTMLElement>('[data-slot="base-node-content"]')
  if (!step) return null
  return keepingFocus(async () => {
    await show(step)
    return doing(
      () =>
        step.dispatchEvent(
          new MouseEvent("dblclick", { bubbles: true, cancelable: true })
        ),
      watch,
      { patient: true }
    )
  })
}

/** Closes the window or menu that is on top, as Escape does. Null when there is none. */
export async function closeTop(watch: Watch): Promise<Did | null> {
  const top = topWindow() ?? inUse(OPEN).at(-1)
  return top ? keepingFocus(() => doing(() => key(top, "Escape"), watch)) : null
}

/** On a phone the sidebar lies over the page, and it would stay there when another one is opened. */
export async function closeSidebar(watch: Watch) {
  if (topWindow()?.matches('[data-sidebar="sidebar"]')) await closeTop(watch)
}

/** Scrolls what is on top. False when there is nothing more that way. */
export function scrollPage(to: "down" | "up" | "top" | "bottom"): boolean {
  const over = topWindow()
  const [box = document.scrollingElement!] = over
    ? [over, ...over.querySelectorAll("*")]
        .filter(
          (element) =>
            element.scrollHeight > element.clientHeight + 4 &&
            /auto|scroll/.test(getComputedStyle(element).overflowY)
        )
        .sort((a, b) => b.clientHeight - a.clientHeight)
    : []
  const end = box.scrollHeight - box.clientHeight
  const now = box.scrollTop
  const most = box.clientHeight * 0.8
  const wanted = { down: now + most, up: now - most, top: 0, bottom: end }[to]
  const next = Math.round(Math.min(end, Math.max(0, wanted)))
  if (Math.abs(next - now) < 2) return false
  box.scrollTo({ top: next, behavior: calm() ? "auto" : "smooth" })
  return true
}
