"use client"

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react"
import { keepInView, readOffset, type Offset } from "../lib/position"

const KEY_STEP = 16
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
 * remembered. `floor` keeps it above something else at the bottom of the screen.
 *
 * For components that only render in the browser.
 */
export function useDraggable(storageKey: string, start: Offset, floor = 0) {
  const [chosen, setChosen] = useState(() =>
    readOffset(localStorage.getItem(storageKey))
  )
  const [view, setView] = useState(viewport)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [dragging, setDragging] = useState(false)
  const drag = useRef<{ x: number; y: number; from: Offset } | null>(null)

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

  const wanted = chosen ?? start
  const at = keepInView(
    { right: wanted.right, bottom: Math.max(wanted.bottom, floor) },
    size,
    view
  )

  const move = (next: Offset) => {
    const kept = keepInView(next, size, view)
    setChosen(kept)
    localStorage.setItem(storageKey, JSON.stringify(kept))
  }
  const drop = () => {
    drag.current = null
    setDragging(false)
  }

  const handle = {
    tabIndex: 0,
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      // The handle also holds buttons, which keep their own clicks.
      const onControl = (event.target as Element).closest("button, a, input")
      if (event.button !== 0 || onControl) return
      event.currentTarget.setPointerCapture(event.pointerId)
      drag.current = { x: event.clientX, y: event.clientY, from: at }
      setDragging(true)
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const held = drag.current
      if (!held) return
      move({
        right: held.from.right - (event.clientX - held.x),
        bottom: held.from.bottom - (event.clientY - held.y),
      })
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
    style: { right: at.right, bottom: at.bottom },
    box,
    handle,
    dragging,
  }
}
