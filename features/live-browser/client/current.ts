/**
 * The live browser that is on the screen now, for Pika. Only the Browser page puts one here, and takes it away again
 * when it closes, so Pika can never use a website that the person doesn't see.
 */
import type { LiveConnection } from "./connection"

export type SiteView = {
  connection: LiveConnection
  /** Opens the browser, as the button on the page does. */
  open: () => void
}

let current: SiteView | null = null
const listeners = new Set<() => void>()

export const siteView = () => current

export function showSite(view: SiteView) {
  current = view
  return () => {
    if (current === view) current = null
  }
}

/** Calls this whenever the person does something on the website themselves. */
export function onOwnUse(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
export const tellOwnUse = () => listeners.forEach((listener) => listener())
