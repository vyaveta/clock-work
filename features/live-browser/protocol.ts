/**
 * What the Browser page and the program on the same computer (worker/live/) say to each other, over a connection that
 * never leaves that computer. Both import this. Pure: no browser and no database. See documentation/PIKA_BROWSER.md.
 */
import z from "zod"

/** The subprotocol both sides have to name. Its number goes up when an older program can't talk to the page. */
export const LIVE_PROTOCOL = "clock-work-live.3"

/** How long the ticket that opens the connection is good for. It also works only once. */
export const TICKET_MS = 60_000

/**
 * Where the program listens. Worked out from the app's address, so the page finds it without being told, and the
 * programs of two apps on one computer don't get in each other's way. A few, as another program may have the first.
 * Below the ports that systems hand out by themselves.
 */
export function livePorts(origin: string) {
  let hash = 2_166_136_261
  for (const letter of origin)
    hash = Math.imul(hash ^ letter.charCodeAt(0), 16_777_619) >>> 0
  const first = hash % 10_000
  return [0, 1_013, 2_027].map((step) => 20_000 + ((first + step) % 10_000))
}

/** The page's size, in its own pixels. Chromium's window can't be narrower than about 500. */
export const SIZE = {
  minWidth: 500,
  maxWidth: 1_920,
  minHeight: 240,
  maxHeight: 1_200,
}
/** How many pictures may be on their way at once. More would only make the view lag behind. */
export const MAX_ON_THE_WAY = 2

const between = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Math.round(value)))
/** In the shape of the view, so that nothing is squashed: a small view shows the page smaller, a huge one larger. */
export function fitSize(width: number, height: number) {
  const larger = Math.max(1, SIZE.minWidth / width, SIZE.minHeight / height)
  const smaller = Math.min(1, SIZE.maxWidth / width, SIZE.maxHeight / height)
  const factor = larger > 1 ? larger : smaller
  return {
    width: between(width * factor, SIZE.minWidth, SIZE.maxWidth),
    height: between(height * factor, SIZE.minHeight, SIZE.maxHeight),
  }
}

const place = z.number().min(-100).max(5_000)
const size = z.number().min(1).max(10_000)
const modifiers = z.number().int().min(0).max(15)
const id = z.number().int().min(1)
const button = z.enum(["none", "left", "middle", "right"])

/** Everything the page can ask for. The program takes nothing else. */
export const viewerMessage = z.discriminatedUnion("t", [
  /** The first message: how large the view is, how sharp the screen, and in which language to ask for pages. */
  z.object({
    t: z.literal("hello"),
    width: size,
    height: size,
    density: z.number().min(0.5).max(8),
    language: z.string().regex(/^[A-Za-z0-9-]{2,20}$/),
  }),
  z.object({ t: z.literal("size"), width: size, height: size }),
  /** A picture was drawn. */
  z.object({ t: z.literal("drawn") }),
  /** Whether someone can see the view. */
  z.object({ t: z.literal("watching"), on: z.boolean() }),
  z.object({ t: z.literal("go"), to: z.string().min(1).max(4_000) }),
  z.object({ t: z.enum(["back", "forward", "reload", "halt"]) }),
  z.object({
    t: z.literal("mouse"),
    what: z.enum(["move", "down", "up"]),
    x: place,
    y: place,
    button,
    /** Buttons held down, as in a browser's own events. */
    held: z.number().int().min(0).max(31),
    clicks: z.number().int().min(0).max(3),
    modifiers,
  }),
  z.object({
    t: z.literal("wheel"),
    x: place,
    y: place,
    dx: z.number().min(-20_000).max(20_000),
    dy: z.number().min(-20_000).max(20_000),
    modifiers,
  }),
  z.object({
    t: z.literal("key"),
    what: z.enum(["down", "up"]),
    key: z.string().min(1).max(30),
    code: z.string().max(30),
    number: z.number().int().min(0).max(255),
    repeat: z.boolean(),
    modifiers,
  }),
  /** Pasted text, or what an input method made. */
  z.object({ t: z.literal("text"), text: z.string().min(1).max(50_000) }),
  z.object({ t: z.literal("copy"), cut: z.boolean() }),
  /** What was picked from a list that `choices` showed. Null: nothing. */
  z.object({
    t: z.literal("choose"),
    index: z.number().int().min(0).max(5_000).nullable(),
  }),
  /** The answer to a question that the site asked. */
  z.object({
    t: z.literal("answer"),
    yes: z.boolean(),
    text: z.string().max(5_000),
  }),
  /** Closes the browser, and forgets what was done in it. */
  z.object({ t: z.literal("stop") }),

  /* For Pika. Each of these gets one `done` with the same id. */

  /** Opens an address, and waits until there is something to see. */
  z.object({ t: z.literal("open"), id, to: z.string().min(1).max(4_000) }),
  z.object({
    t: z.literal("travel"),
    id,
    to: z.enum(["back", "forward", "reload"]),
  }),
  /** What can be used on the page, by name. */
  z.object({ t: z.literal("look"), id }),
  /** The text of the page. */
  z.object({ t: z.literal("read"), id }),
  z.object({
    t: z.literal("scroll"),
    id,
    to: z.enum(["down", "up", "top", "bottom"]),
  }),
  /** Something with one of the things `look` told about. The cursor goes there first. */
  z.object({
    t: z.literal("use"),
    id,
    ref: z.string().max(40),
    /** `show` only points at it. `enter` presses that key in it. */
    how: z.enum(["show", "press", "fill", "enter"]),
    text: z.string().max(5_000).default(""),
    /** Without the way there, for people who don't want things to move. */
    calm: z.boolean().default(false),
  }),
  /** Stops what Pika is doing there right now. */
  z.object({ t: z.literal("leave") }),
])
export type ViewerMessage = z.infer<typeof viewerMessage>
export type PikaMessage = Extract<ViewerMessage, { id: number }>

/** Something on a site that can be used. The same words as in features/pika/lib/screen.ts, which reads them. */
export type SiteControl = {
  /** Good until the page changes, or the next `look`. */
  ref: string
  kind:
    | "link"
    | "button"
    | "tab"
    | "menu item"
    | "choice"
    | "field"
    | "list"
    | "switch"
    | "tick box"
    | "slider"
    | "file"
  name: string
  /** The card, the row or the part of the page it is in, where there are more with that name. */
  within: string
  off?: boolean
  on?: boolean
  open?: boolean
  opens?: boolean
  /** A field with something in it. What that is isn't told. */
  filled?: boolean
  value?: string
  options?: string[]
  /** A password, a card number and the like: only for the person. */
  secret?: boolean
  inForm?: boolean
  submits?: boolean
  /** A field that looks something up, or the button beside it. */
  looksUp?: boolean
  /** It only goes to an address, as links do. */
  goes?: boolean
  /** What it costs, as the page says it. */
  price?: string
  /** Where something that costs something leads. An AI isn't told. */
  to?: string
  /** It can be seen without scrolling. */
  inView?: boolean
  /** In the menu, at the top or at the bottom of the site, as on all its pages. */
  nav?: boolean
}
export type SiteLook = { url: string; title: string; controls: SiteControl[] }

/** What came of something Pika did. */
export type Done = {
  t: "done"
  id: number
  /** Why it didn't happen, or not all of it. */
  problem?:
    | "gone"
    | "off"
    | "covered"
    | "secret"
    | "stopped"
    | "busy"
    | "failed"
    /** The list has no such option. */
    | "option"
  /** The page's own words for what went wrong. */
  says?: string
  look?: SiteLook
  text?: string
  /** Whether there was more to scroll to, or a page to go to. */
  moved?: boolean
}

export type PageState = {
  /** Empty until a page was opened. */
  url: string
  title: string
  loading: boolean
  back: boolean
  forward: boolean
}

/** What the program tells the page, apart from the pictures, which come as they are. */
export type ProgramMessage =
  | { t: "ready"; width: number; height: number }
  | ({ t: "page" } & PageState)
  /** Something to know, such as a page that didn't open. */
  | { t: "notice"; text: string }
  /** The mouse pointer the site wants here. */
  | { t: "pointer"; style: string }
  | { t: "copied"; text: string }
  /** A site's drop-down list, which is not in the picture. `selected` is -1 when nothing is. */
  | {
      t: "choices"
      x: number
      y: number
      width: number
      selected: number
      options: { label: string; disabled: boolean }[]
    }
  | {
      t: "question"
      kind: "alert" | "confirm" | "prompt"
      text: string
      value: string
    }
  /** The question or the list is gone. */
  | { t: "settled" }
  /** Where Pika's cursor goes: around this. */
  | {
      t: "aim"
      x: number
      y: number
      width: number
      height: number
      /** It is pressed now. */
      pressed: boolean
    }
  | Done

/** Why the program ended a connection, as WebSocket close codes. */
export const CLOSED = {
  /** The browser was closed. */
  stopped: 4_000,
  /** The view was opened somewhere else. */
  replaced: 4_001,
  /** The ticket was not accepted; the reason says why. */
  refused: 4_003,
  /** Nobody used it for a long time. */
  idle: 4_008,
  /** The browser could not start, or broke. */
  failed: 4_011,
} as const

/** Mouse pointers that are passed on. Anything else is shown as the usual arrow. */
export const POINTERS = new Set([
  "default",
  "pointer",
  "text",
  "vertical-text",
  "crosshair",
  "move",
  "grab",
  "grabbing",
  "not-allowed",
  "wait",
  "progress",
  "help",
  "zoom-in",
  "zoom-out",
  "col-resize",
  "row-resize",
  "ew-resize",
  "ns-resize",
  "nesw-resize",
  "nwse-resize",
  "none",
])

const SEARCH = "https://duckduckgo.com/?q="

/** What was typed in the address bar as an address: a web address as it is, and anything else as a search. */
export function readTyped(typed: string) {
  const text = typed.trim()
  if (!text) return null
  const search = SEARCH + encodeURIComponent(text)
  if (/\s/.test(text)) return search
  const written = /^https?:\/\//i.test(text)
  // Another scheme, such as file: or javascript:. A port also has a colon: "example.com:8080".
  if (!written && /^[a-z][a-z0-9+.-]*:(?!\d+(?:\/|$))/i.test(text))
    return search
  try {
    const url = new URL(written ? text : `https://${text}`)
    if (url.username || url.password) return search
    // "shirts" alone is a search. "example.com" and "192.168.1.1" are addresses, whether they may be opened or not.
    if (
      !written &&
      !url.hostname.includes(".") &&
      !url.hostname.startsWith("[") &&
      url.hostname !== "localhost"
    )
      return search
    return url.href
  } catch {
    return search
  }
}
