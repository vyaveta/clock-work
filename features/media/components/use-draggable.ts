"use client"

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from "react"
import {
  keepInView,
  readPlace,
  toOffset,
  toPlace,
  type Offset,
  type Place,
} from "../lib/position"

const KEY_STEP = 16
/** A press that moves less than this is a click: a finger is never quite still. */
const SLACK = 5
const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [KEY_STEP, 0],
  ArrowRight: [-KEY_STEP, 0],
  ArrowUp: [0, KEY_STEP],
  ArrowDown: [0, -KEY_STEP],
}

const viewport = () => ({
  width: document.documentElement.clientWidth,
  height: window.innerHeight,
})

/**
 * A fixed box the person can move by a handle, with the mouse, a finger or the arrow keys. Where they leave it is
 * remembered. `floor` keeps it above something else at the bottom of the screen. The handle can be a button: it is
 * still clicked, but not by a drag.
 *
 * For components that only render in the browser.
 */
export function useDraggable(
  storageKey: string,
  start: Place | ((screenWidth: number) => Place),
  floor = 0
) {
  const [chosen, setChosen] = useState(() =>
    readPlace(localStorage.getItem(storageKey))
  )
  const [view, setView] = useState(viewport)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [dragging, setDragging] = useState(false)
  const drag = useRef<{ x: number; y: number; from: Offset } | null>(null)
  const moved = useRef(false)

  useEffect(() => {
    const resized = () => setView(viewport())
    window.addEventListener("resize", resized)
    return () => window.removeEventListener("resize", resized)
  }, [])

  /** Put on the element whose size is the box's: its size changes as it opens and closes. */
  const box = useCallback((node: HTMLElement | null) => {
    if (!node) return
    const observer = new ResizeObserver(() =>
      setSize({ width: node.offsetWidth, height: node.offsetHeight })
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  const wanted = chosen ?? (typeof start === "function" ? start(view.width) : start)
  const offset = toOffset(wanted, size, view)
  const at = keepInView(
    { right: offset.right, bottom: Math.max(offset.bottom, floor) },
    size,
    view
  )

  const move = (next: Offset) => {
    const kept = toPlace(keepInView(next, size, view), size, view)
    setChosen(kept)
    localStorage.setItem(storageKey, JSON.stringify(kept))
  }
  const drop = () => {
    drag.current = null
    setDragging(false)
    // The click that ends a drag comes before this.
    window.setTimeout(() => (moved.current = false))
  }

  const handle = {
    tabIndex: 0,
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      // The handle also holds buttons, which keep their own clicks.
      const control = (event.target as Element).closest("button, a, input")
      const onControl = control !== null && control !== event.currentTarget
      if (event.button !== 0 || onControl) return
      moved.current = false
      event.currentTarget.setPointerCapture(event.pointerId)
      drag.current = { x: event.clientX, y: event.clientY, from: at }
      setDragging(true)
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const held = drag.current
      if (!held) return
      const x = event.clientX - held.x
      const y = event.clientY - held.y
      if (!moved.current && Math.hypot(x, y) < SLACK) return
      moved.current = true
      move({ right: held.from.right - x, bottom: held.from.bottom - y })
    },
    onClickCapture: (event: MouseEvent<HTMLElement>) => {
      if (!moved.current) return
      event.preventDefault()
      event.stopPropagation()
    },
    onPointerUp: drop,
    onPointerCancel: drop,
    onLostPointerCapture: drop,
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      const step = ARROWS[event.key]
      if (!step || event.target !== event.currentTarget) return
      event.preventDefault()
      move({ right: at.right + step[0], bottom: at.bottom + step[1] })
    },
  }

  return {
    style:
      "top" in wanted
        ? { right: at.right, top: view.height - size.height - at.bottom }
        : { right: at.right, bottom: at.bottom },
    box,
    handle,
    dragging,
  }
}
