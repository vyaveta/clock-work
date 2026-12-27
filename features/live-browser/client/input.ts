import type { ViewerMessage } from "../protocol"

type Key = Extract<ViewerMessage, { t: "key" }>
type Modifiers = {
  altKey: boolean
  ctrlKey: boolean
  metaKey: boolean
  shiftKey: boolean
}

/** As Chromium counts them. */
export const modifiersOf = (event: Modifiers) =>
  (event.altKey ? 1 : 0) +
  (event.ctrlKey ? 2 : 0) +
  (event.metaKey ? 4 : 0) +
  (event.shiftKey ? 8 : 0)

/** With Ctrl or Cmd, only these go to the site. The rest stay the person's own browser's, such as a new tab. */
const SHORTCUTS = new Set([
  "a",
  "z",
  "y",
  "backspace",
  "delete",
  "enter",
  "home",
  "end",
  "arrowleft",
  "arrowright",
  "arrowup",
  "arrowdown",
])

type Pressed = Modifiers &
  Pick<KeyboardEvent, "key" | "code" | "keyCode" | "repeat">

/**
 * What a key press is for: the site, the clipboard, leaving the view, or the person's own browser (null). Ctrl+V is
 * the browser's as well: it then hands over what is on the clipboard.
 */
export function readKey(
  event: Pressed
): Key | { t: "copy"; cut: boolean } | "leave" | null {
  const { key, code, keyCode, repeat, altKey, shiftKey } = event
  // On its way to becoming a character: accents, Chinese, emoji. The text comes by itself when it is done.
  if (
    key === "Process" ||
    key === "Dead" ||
    key === "Unidentified" ||
    keyCode === 229
  )
    return null
  if (key === "Escape" && shiftKey) return "leave"
  if (/^F\d+$/.test(key) || key === "Meta" || key.length > 30) return null
  const name = key.toLowerCase()
  if ((event.ctrlKey || event.metaKey) && !altKey) {
    if (name === "c" || name === "x") return { t: "copy", cut: name === "x" }
    if (!SHORTCUTS.has(name) && !["control", "shift"].includes(name))
      return null
  }
  return {
    t: "key",
    what: "down",
    key,
    code: code.slice(0, 30),
    number: Math.min(255, keyCode),
    repeat,
    modifiers: modifiersOf(event),
  }
}

/** How far a wheel turned, in pixels. Some mice count in lines or pages. */
export const wheelPixels = (
  {
    deltaX,
    deltaY,
    deltaMode,
  }: Pick<WheelEvent, "deltaX" | "deltaY" | "deltaMode">,
  pageHeight: number
) => {
  const unit = deltaMode === 1 ? 32 : deltaMode === 2 ? pageHeight : 1
  const limit = (value: number) =>
    Math.max(-20_000, Math.min(20_000, value * unit))
  return { dx: limit(deltaX), dy: limit(deltaY) }
}

/** Counts double and triple clicks: soon after the last one, and near it. */
export function createClickCounter() {
  let last = { at: -Infinity, x: 0, y: 0, button: -1, count: 0 }
  return (at: number, x: number, y: number, button: number) => {
    const again =
      at - last.at < 500 &&
      Math.hypot(x - last.x, y - last.y) < 6 &&
      button === last.button
    last = { at, x, y, button, count: again ? (last.count % 3) + 1 : 1 }
    return last.count
  }
}
