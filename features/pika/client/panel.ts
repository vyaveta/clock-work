/** Whether Pika is on the screen. Kept apart from the rest of Pika, which only loads when it is first opened. */
import { useSyncExternalStore } from "react"

export type Panel = {
  open: boolean
  /** Only the orb, what is going on and a line to type in, to work beside it. */
  small: boolean
  /** On the other side of the screen, away from something on the page. */
  aside: boolean
  /** Words to put in the text field, from a "try it" button elsewhere. */
  draft: string
}

const CLOSED: Panel = { open: false, small: false, aside: false, draft: "" }
let state = CLOSED
const listeners = new Set<() => void>()

function set(patch: Partial<Panel>) {
  state = { ...state, ...patch }
  listeners.forEach((listener) => listener())
}

export const usePanel = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => state,
    () => CLOSED
  )

/** Where the canvas is free to show something: not behind the panel, where there is room beside it. */
export function besidePanel() {
  const covered = state.open && !state.small && window.innerWidth >= 1024
  // Its width, and the gaps around it (components/frame.ts).
  const [free, taken] = ["8%", covered ? "432px" : "8%"] as const
  return {
    top: "20%",
    bottom: "20%",
    left: state.aside ? taken : free,
    right: state.aside ? free : taken,
  } as const
}

export const openPanel = (draft = "") =>
  set({ open: true, small: false, aside: false, draft })
export const closePanel = () => set(CLOSED)
export const togglePanel = () => (state.open ? closePanel() : openPanel())
export const shrinkPanel = (small: boolean) => set({ small })
/** Makes itself small on a screen that isn't as wide as this, where it covers what there is to see. */
export const makeRoom = (width: number) => {
  if (state.open && !state.small && window.innerWidth < width) shrinkPanel(true)
}
/** Goes to the other side when it is in front of something they have to see, or makes itself small. */
export function makeWayFor(element: HTMLElement) {
  const panel = document.querySelector(".pika-panel")?.getBoundingClientRect()
  if (!panel) return
  const box = element.getBoundingClientRect()
  /** Whether more than half of it would be behind the panel, with its left side there. */
  const hides = (left: number) =>
    Math.min(box.right, left + panel.width) - Math.max(box.left, left) >
      box.width / 2 &&
    box.top < panel.bottom &&
    box.bottom > panel.top
  if (!hides(panel.left)) return
  if (!hides(window.innerWidth - panel.right))
    return set({ aside: !state.aside })
  shrinkPanel(true)
  element.scrollIntoView({ block: "center", inline: "nearest" })
}
/** Back to its own place, on another page. */
export const comeBack = () => {
  if (state.aside) set({ aside: false })
}
/** A window, a menu or a list is open, and keeps everything else on the page from being used. */
export const isHeld = () => document.body.style.pointerEvents === "none"
/** The text field has taken it. */
export const draftTaken = () => {
  if (state.draft) set({ draft: "" })
}
