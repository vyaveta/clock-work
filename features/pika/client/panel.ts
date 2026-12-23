/** Whether Pika is on the screen. Kept apart from the rest of Pika, which only loads when it is first opened. */
import { useSyncExternalStore } from "react"

export type Panel = {
  open: boolean
  /** Only the orb, what is going on and a line to type in, to work beside it. */
  small: boolean
  /** Words to put in the text field, from a "try it" button elsewhere. */
  draft: string
}

const CLOSED: Panel = { open: false, small: false, draft: "" }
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
  return {
    top: "20%",
    bottom: "20%",
    left: "8%",
    // Its width, and the gaps around it (components/frame.ts).
    right: covered ? "432px" : "8%",
  } as const
}

export const openPanel = (draft = "") =>
  set({ open: true, small: false, draft })
export const closePanel = () => set(CLOSED)
export const togglePanel = () => (state.open ? closePanel() : openPanel())
export const shrinkPanel = (small: boolean) => set({ small })
/** Makes itself small on a screen that isn't as wide as this, where it covers what there is to see. */
export const makeRoom = (width: number) => {
  if (state.open && !state.small && window.innerWidth < width)
    shrinkPanel(true)
}
/** A window, a menu or a list is open, and keeps everything else on the page from being used. */
export const isHeld = () => document.body.style.pointerEvents === "none"
/** The text field has taken it. */
export const draftTaken = () => {
  if (state.draft) set({ draft: "" })
}
