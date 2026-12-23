"use client"

import { useEffect, useEffectEvent, useRef, type ComponentProps } from "react"
import { createPortal } from "react-dom"
import { DismissableLayer } from "radix-ui/internal"
import { cn } from "@/lib/utils"
import { isHeld, makeRoom, usePanel } from "../client/panel"
import { FRAME } from "./frame"

/** From this width on, a window fits beside the whole panel. See .pika-panel in app/globals.css. */
const BESIDE_WINDOW = 1280
const WINDOWS =
  '[data-slot="dialog-content"], [data-slot="alert-dialog-content"], [data-slot="sheet-content"], [data-slot="drawer-content"]'

/**
 * Pika's panel, which stays usable while a window is open over the page. Such a window takes the mouse, the keyboard
 * and the scrolling from everything behind it. Pika isn't behind it: it helps with what is in it.
 */
export function Afloat({
  size,
  onEscape,
  className,
  ...props
}: ComponentProps<"section"> & {
  size: "small" | "full"
  onEscape: () => void
}) {
  const { aside } = usePanel()
  const box = useRef<HTMLElement>(null)
  const escape = useEffectEvent(onEscape)

  useEffect(() => {
    const panel = box.current
    if (!panel) return
    const isMine = (target: EventTarget | null) =>
      target instanceof Node && panel.contains(target)

    // A window takes back the focus when it hears that it went elsewhere.
    const came = (event: FocusEvent) => {
      if (isHeld() && isMine(event.target)) event.stopPropagation()
    }
    const left = (event: FocusEvent) => {
      if (!isHeld() || !isMine(event.relatedTarget)) return
      event.stopPropagation()
      // What was left still has to know, for a field that is checked or saved then. Only not where the focus went.
      event.target?.dispatchEvent(new FocusEvent("focusout", { bubbles: true }))
    }
    // Escape is for Pika when it is pressed in Pika, not for the window beside it.
    const pressed = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing || !isMine(event.target))
        return
      event.stopPropagation()
      escape()
    }
    window.addEventListener("focusin", came, true)
    window.addEventListener("focusout", left, true)
    window.addEventListener("keydown", pressed, true)
    // It also keeps everything outside of it from being scrolled.
    const mine = (event: Event) => event.stopPropagation()
    const scrolls = ["wheel", "touchstart", "touchmove"] as const
    for (const name of scrolls)
      panel.addEventListener(name, mine, { passive: true })
    return () => {
      window.removeEventListener("focusin", came, true)
      window.removeEventListener("focusout", left, true)
      window.removeEventListener("keydown", pressed, true)
      for (const name of scrolls) panel.removeEventListener(name, mine)
    }
  }, [])

  // Where a window doesn't fit beside it, the panel makes itself small as soon as one opens.
  useEffect(() => {
    const opened = new MutationObserver(() => {
      if (isHeld() && document.querySelector(WINDOWS)) makeRoom(BESIDE_WINDOW)
    })
    opened.observe(document.body, {
      attributes: true,
      attributeFilter: ["style"],
    })
    return () => opened.disconnect()
  }, [])

  return createPortal(
    <DismissableLayer.Branch asChild>
      <section
        ref={box}
        aria-label="Pika"
        // A window hides everything else from screen readers, except what has this.
        aria-live="off"
        data-pika="hidden"
        data-size={size}
        data-aside={aside || undefined}
        className={cn(FRAME, "pika-panel pointer-events-auto", className)}
        {...props}
      />
    </DismissableLayer.Branch>,
    document.body
  )
}
