/**
 * Pika's hands: pressing, filling in and reading what is on a page, for any page of the app. What it may do by itself
 * is in lib/caution.ts, how it is done in page.ts. Here is what is said about it, and what is asked first.
 */
import { careToFill, careToPress, forAi } from "../lib/caution"
import type { PageStep, Step } from "../lib/commands"
import { listed } from "../lib/describe"
import {
  changeText,
  FILLABLE,
  findControl,
  isPrivate,
  labelsOf,
  lookText,
  optionNamed,
  SENDS,
  toPress,
  type Kind,
} from "../lib/screen"
import {
  closeTop,
  fillControl,
  gone,
  hasPrivate,
  isLoading,
  isOpen,
  mark,
  missingIn,
  openStepSettings,
  pageText,
  pressControl,
  readScreen,
  scrollPage,
  sendingButton,
  settled,
  valueIn,
  whatFollows,
  type Did,
  type Found,
  type Seen,
  type Watch,
} from "./page"
import type { Asked, Outcome } from "./runner"

/** What the rest of the app has to help with. */
export type Around = {
  watch: Watch
  asked: Asked
  /** The page that is called that, to open it when nothing on this one is. */
  openPage: (name: string) => Promise<Outcome> | null
  /** Puts the step with that name in view. Null when the canvas has none. */
  stepOnCanvas: (name: string) => Promise<string | null>
}

/** Read out, more than this gets long. An AI can take in more. */
export const READ_OUT = 1_200
export const READ_BY_AI = 5_000

export const quoted = (name: string) => `“${name}”`
export const failed = (say: string): Outcome => ({ say, failed: true })

/** Leaves something to the person, and shows where it is. */
function theirs({ element, secret }: Found, say: string): Outcome {
  mark(element)
  return {
    say: `${say} I've marked it for you.`,
    failed: true,
    over: true,
    secret,
  }
}

const labelOf = (control: Found, { controls }: Seen) =>
  labelsOf(controls)[controls.indexOf(control)]

const PRESSABLE: ReadonlySet<Kind> = new Set<Kind>([
  "button",
  "menu item",
  "tab",
  "link",
])

/** There is nothing with that name. Says what there is, where that is only a few. */
function notFound(
  said: string,
  { over, controls }: Seen,
  kinds: ReadonlySet<Kind>
): Outcome {
  if (isLoading())
    return failed("This page is still loading. Ask me again in a moment.")
  const labels = labelsOf(controls)
  const others = controls.flatMap((control, index) =>
    kinds.has(control.kind) &&
    !control.frame &&
    !control.off &&
    !isPrivate(control) &&
    forAi(control)
      ? [quoted(labels[index])]
      : []
  )
  return failed(
    `I can't find ${quoted(said)}${kinds === FILLABLE ? " to fill in" : ""} ${over ? "in this window" : "on this page"}.${others.length && others.length <= 6 ? ` There is ${listed(others)}.` : ""}`
  )
}

/** More than one has that name. The person picks one, and an AI looks closer. */
export function whichOne(
  options: string[],
  stepFor: (name: string) => Step,
  {
    asked,
    question,
    personal,
    instead,
  }: {
    asked: Asked
    question: string
    /** An AI isn't told what there is, so only the person can pick one. */
    personal?: boolean
    /** What is done when it is none of these. */
    instead?: Step[]
  }
): Outcome {
  // In a live conversation it is the AI that asks them.
  if (personal && asked.live)
    return failed(
      `${question} There are ${options.length}, with names you don't get to see. Ask them for the name.`
    )
  if (asked.reader && !personal)
    return failed(
      `${question} There is ${listed(options.slice(0, 15).map(quoted))}.`
    )
  return {
    say: question,
    waiting: {
      for: "choice",
      question,
      options: options
        .slice(0, 8)
        .map((label) => ({ label, steps: [stepFor(label)] })),
      instead,
    },
  }
}

/**
 * Asks first, unless they have said yes to this very question already. `plain`: the question without names that an AI
 * isn't told.
 */
export const needsYes = (
  { agreed }: Asked,
  question: string,
  step: Step,
  plain = question
): Outcome | null =>
  agreed === true || agreed === question
    ? null
    : {
        say: question,
        ...(plain === question ? {} : { tell: plain, later: plain }),
        asks: { question, yes: step },
      }

export const press = (name: string): Step => ({ do: "press", with: { name } })

/** The app has a question of its own. Pika passes it on, and presses the button for the answer. */
function passOn(
  { title, text }: { title: string; text: string },
  asks: { yes: string[]; no: string | null },
  opened: HTMLElement
): Outcome {
  const question = title || text || "Are you sure?"
  const say = title && text ? `${title} ${text}` : question
  // Answered in the window itself: then it doesn't need to be asked any more.
  const until = gone(opened)
  const [yes] = asks.yes
  if (!yes)
    return {
      say: `${say} That can't be undone, so it's up to you.`,
      failed: true,
      over: true,
    }
  if (asks.yes.length > 1)
    return {
      say,
      waiting: {
        for: "choice",
        question,
        options: asks.yes.map((name) => ({
          label: name,
          steps: [press(name)],
        })),
      },
      until,
    }
  return {
    say,
    asks: {
      question,
      yes: press(yes),
      no: asks.no ? press(asks.no) : undefined,
      words: asks.no ? { yes, no: asks.no } : undefined,
    },
    until,
  }
}

/** What came of it. `done` is what is said when nothing on the page says more. */
function after(change: Did, done: string, asked: Asked): Outcome {
  const { window, opened, menu, messages, problems } = change
  if (window?.asks && opened) return passOn(window, window.asks, opened)
  // What is in a menu that would delete something isn't offered.
  const options = menu.filter((name) => {
    const care = careToPress({ kind: "menu item", name, within: "" })
    return care !== "never" && care !== "theirs"
  })
  if (options.length && !asked.reader)
    return {
      ...whichOne(options, press, {
        asked,
        question: "Which one?",
        instead: [press("close")],
      }),
      until: opened ? gone(opened) : undefined,
    }
  return {
    say: changeText(change) || done,
    failed: problems.length > 0,
    // An AI has said what it was going to do. What the app answered to that is news.
    answer: messages.length > 0,
  }
}

/** For what the page can ask about before it goes on, like leaving unsaved changes behind. Null when it doesn't ask. */
export const askedFirst = async (
  asks: () => boolean,
  { watch, asked }: Pick<Around, "watch" | "asked">
): Promise<Outcome | null> =>
  // Its question isn't drawn yet when this looks at what is open now.
  asks() ? after(await whatFollows(watch), "", asked) : null

const isOff = (control: Found, label: string, { problems }: Seen): Outcome => {
  mark(control.element)
  const reasons = control.why ? [control.why] : problems
  return failed(
    `${quoted(label)} can't be used right now.${reasons.length ? ` It says: ${reasons.join(" ")}` : ""}`
  )
}

async function doPress(said: string, around: Around): Promise<Outcome> {
  const { watch, asked, openPage } = around
  const screen = readScreen()
  const sends = SENDS.test(said) ? sendingButton(screen.controls) : undefined
  const match = findControl(said, screen.controls)
  const named = match && toPress(match)
  const found = named ?? (sends ? { item: sends, exact: true } : null)
  if (!found?.exact) {
    if (/^close\b/i.test(said)) {
      const change = await closeTop(watch)
      if (change) return after(change, "Closed.", asked)
    }
    // "Press What's new" can also be said from another page.
    const opening = openPage(said)
    if (opening) return opening
  }
  if (!found) {
    // "Public" is something to choose, in the list of who can see it.
    const labels = labelsOf(screen.controls)
    const having = screen.controls.flatMap(({ kind, options = [] }, index) =>
      kind === "list" && optionNamed(said, options) >= 0 ? [labels[index]] : []
    )
    return having.length === 1
      ? doFillIn(having[0], said, around)
      : notFound(said, screen, PRESSABLE)
  }
  if ("between" in found)
    return whichOne(
      found.between.map((control) => labelOf(control, screen)),
      press,
      {
        asked,
        personal: found.between.some(isPrivate),
        question:
          found.between.length > 8
            ? `There are ${found.between.length} of those. Which one? Say what it belongs to as well.`
            : "Which one do you mean?",
      }
    )

  const control = found.item
  const label = labelOf(control, screen)
  if (control.off) return isOff(control, label, screen)
  const care = careToPress(control)
  if (care === "never")
    return theirs(
      control,
      `${quoted(label)} takes something away, and I never do that.`
    )
  if (care === "theirs")
    return theirs(
      control,
      `${quoted(label)} is one you have to press yourself.`
    )
  if (control.kind === "list" && control.options)
    return whichOne(
      control.options,
      (text) => ({ do: "fill_in", with: { field: label, text } }),
      {
        asked,
        question: `What should ${quoted(label)} be?`,
        personal: control.personal,
      }
    )
  const missing = missingIn(control)
  if (missing) {
    mark(missing.element)
    return failed(`${quoted(missing.name)}: ${missing.says}`)
  }
  if (care === "ask") {
    const [question, plain] = questionFor(control, label, screen)
    const asking = needsYes(asked, question, press(label), plain)
    if (asking) {
      mark(control.element)
      return asking
    }
  }
  const change = await pressControl(control, watch)
  const open = isOpen(control.element)
  // "Toggle Sidebar" is what the button is called, not what it opens.
  const part = quoted(control.name.replace(/^toggle\s+/i, ""))
  return after(
    change,
    control.open === undefined || open === undefined || open === control.open
      ? `Pressed ${quoted(label)}.`
      : `${part} is ${open ? "open" : "closed"}.`,
    asked
  )
}

/**
 * What is asked before it is pressed, and the same without names that an AI isn't told. An answer to the app's own
 * question is asked in the app's words.
 */
function questionFor(
  control: Found,
  label: string,
  { over, title }: Seen
): [question: string, plain?: string] {
  if (control.answers && over?.title) return [over.title]
  if (control.kind === "switch" || control.kind === "tick box")
    return [`Turn ${control.on ? "off" : "on"} ${quoted(label)}?`]
  const { name, within } = control
  const plain = `Press ${quoted(isPrivate(control) ? name : label)}?`
  // "Approve" says little without what it is for.
  const known = [label, title, over?.title ?? ""]
  if (!/\p{L}{2}/u.test(within) || known.some((text) => text.includes(within)))
    return [`Press ${quoted(label)}?`, plain]
  const question = `Press ${quoted(`${name} (${within})`)}?`
  return [question, control.belongsToSomeone ? plain : question]
}

async function doFillIn(
  field: string,
  said: string,
  { watch, asked }: Around
): Promise<Outcome> {
  const screen = readScreen()
  const found = findControl(
    field,
    screen.controls.filter(({ kind }) => FILLABLE.has(kind))
  )
  const stepFor = (name: string, words = said): Step => ({
    do: "fill_in",
    with: { field: name, text: words },
  })
  if (!found) return notFound(field, screen, FILLABLE)
  if ("between" in found)
    return whichOne(
      found.between.map((control) => labelOf(control, screen)),
      stepFor,
      {
        asked,
        question: "Which one do you mean?",
        personal: found.between.some(isPrivate),
      }
    )

  const control = found.item
  const label = labelOf(control, screen)
  // The way the list has it: "Done", for "done".
  const text = control.options?.[optionNamed(said, control.options)] ?? said
  const care = careToFill(control)
  if (care === "theirs" || care === "never")
    return theirs(
      control,
      control.secret
        ? `${quoted(label)} is for you to type, as I never handle passwords or keys.`
        : control.kind === "file"
          ? `Only you can pick a file for ${quoted(label)}.`
          : `${quoted(label)} is one you have to change yourself.`
    )
  if (control.off) return isOff(control, label, screen)
  const turns = control.kind === "switch" || control.kind === "tick box"
  const on = /^(on|yes|true|check|tick|enable)/i.test(text)
  if (turns ? Boolean(control.on) === on : isSetTo(control, text))
    return {
      // An AI isn't told how a step was set.
      say: `${quoted(label)} is ${screen.settings && asked.reader ? "" : "already "}${turns ? (on ? "on" : "off") : `set to ${text}`}.`,
    }
  if (care === "ask") {
    const question = turns
      ? `Turn ${on ? "on" : "off"} ${quoted(label)}?`
      : `Set ${quoted(label)} to ${quoted(text)}?`
    const asking = needsYes(asked, question, stepFor(label))
    if (asking) {
      mark(control.element)
      return asking
    }
  }
  const filled = await fillControl(control, text, watch)
  if ("problem" in filled) return failed(filled.problem)
  if ("options" in filled)
    return filled.options.length
      ? whichOne(filled.options, (option) => stepFor(label, option), {
          asked,
          question: `${quoted(label)} has no ${quoted(text)}. Which one should it be?`,
          personal: filled.personal,
        })
      : failed(`${quoted(label)} has nothing to choose from.`)
  typedAt = Date.now()
  return after(
    filled.change,
    turns
      ? `${quoted(label)} is ${on ? "on" : "off"}.`
      : control.kind === "list" || control.kind === "slider"
        ? `${quoted(label)} is set to ${text}.`
        : `${text ? "Filled in" : "Emptied"} ${quoted(label)}.`,
    asked
  )
}

const isSetTo = ({ kind, value }: Found, text: string) =>
  kind === "list" && value?.toLowerCase() === text.toLowerCase()

/** When something was last filled in: a list may be about to follow what was typed in a search field. */
let typedAt = 0

async function doLook({ watch, asked }: Around): Promise<Outcome> {
  await settled(watch, { patient: Date.now() - typedAt < 2_000 })
  // An AI gets to see all of it (see `screen` in lib/prompt.ts).
  return asked.reader
    ? { say: "" }
    : { say: lookText(readScreen(), forAi), answer: true }
}

/** An AI has to ask before it gets to know this. */
export const READ_TO_THEM =
  "(You read it to them. You don't know what it says: for that there is read_page, and they have to agree.)"

export const shorten = (text: string, most: number) =>
  text.length > most ? `${text.slice(0, most).trimEnd()}…` : text

async function doRead(
  field: string | undefined,
  { watch, asked }: Around
): Promise<Outcome> {
  const { reader } = asked
  const step: Step = { do: "read_page", with: field ? { field } : {} }
  if (field) {
    const screen = readScreen()
    const found = findControl(
      field,
      screen.controls.filter(({ kind }) => kind === "field")
    )
    if (!found) return failed(`I can't find a field called ${quoted(field)}.`)
    if ("between" in found)
      return whichOne(
        found.between.map((control) => labelOf(control, screen)),
        (name) => ({ do: "read_page", with: { field: name } }),
        {
          asked,
          question: "Which one do you mean?",
          personal: found.between.some(isPrivate),
        }
      )
    const label = labelOf(found.item, screen)
    if (found.item.secret)
      return theirs(
        found.item,
        `${quoted(label)} is a password or a key, so I don't read it.`
      )
    const value = valueIn(found.item)
    if (!value.trim())
      return { say: `${quoted(label)} is empty.`, answer: true }
    if (!reader)
      return {
        say: shorten(value, READ_OUT),
        later: READ_TO_THEM,
        answer: true,
      }
    return (
      needsYes(
        asked,
        `Let ${reader} read what is in ${quoted(label)}?`,
        step
      ) ?? {
        say: "",
        tell: `In ${quoted(label)}: ${shorten(value, READ_BY_AI)}`,
      }
    )
  }

  await settled(watch)
  const text = pageText()
  if (!text) return failed("There is no text to read here.")
  if (!reader)
    return { say: shorten(text, READ_OUT), later: READ_TO_THEM, answer: true }
  const { title, over } = readScreen()
  return (
    needsYes(
      asked,
      `Let ${reader} read ${quoted(over?.title || title)}?${hasPrivate() ? " It has names and details I would otherwise keep from it." : ""}`,
      step
    ) ?? { say: "", tell: `The page says:\n${shorten(text, READ_BY_AI)}` }
  )
}

/** Does one thing on the page that is open. */
export async function onPage(step: PageStep, around: Around): Promise<Outcome> {
  switch (step.do) {
    case "look":
      return doLook(around)
    case "press":
      return doPress(step.with.name, around)
    case "fill_in":
      return doFillIn(step.with.field, step.with.text, around)
    case "read_page":
      return doRead(step.with.field, around)
    case "scroll": {
      const { to } = step.with
      if (scrollPage(to)) return { say: "" }
      return {
        say:
          to === "down" || to === "bottom"
            ? "That's the end of it."
            : "This is the top.",
      }
    }
    case "open_step": {
      const { name } = step.with
      const id = await around.stepOnCanvas(name)
      const change = id && (await openStepSettings(id, around.watch))
      return change
        ? after(change, "Here are its settings.", around.asked)
        : failed(`There is no ${name} step on this canvas.`)
    }
  }
}
