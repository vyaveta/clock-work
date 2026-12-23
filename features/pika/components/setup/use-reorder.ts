"use client"

import { useRef, useState, type CSSProperties, type PointerEvent } from "react"

type Drag = { from: number; to: number; by: number }

/**
 * Dragging the rows of a list into another order by their handles, with the mouse or a finger. The rows between where
 * it was and where it is move aside while it is held.
 */
export function useReorder(onMove: (from: number, to: number) => void) {
  const list = useRef<HTMLOListElement>(null)
  const held = useRef<{ y: number; rows: DOMRect[] } | null>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const [height, setHeight] = useState(0)

  const drop = () => {
    held.current = null
    if (drag && drag.to !== drag.from) onMove(drag.from, drag.to)
    setDrag(null)
  }

  const handle = (index: number) => ({
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (event.button !== 0 || !list.current) return
      event.currentTarget.setPointerCapture(event.pointerId)
      const rows = [...list.current.children].map((row) =>
        row.getBoundingClientRect()
      )
      held.current = { y: event.clientY, rows }
      setHeight(rows[index].height)
      setDrag({ from: index, to: index, by: 0 })
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const { current } = held
      if (!current) return
      const { y, rows } = current
      const middle = (row: DOMRect) => row.top + row.height / 2
      // No further than the ends of the list.
      const by = Math.min(
        rows.at(-1)!.bottom - rows[index].bottom,
        Math.max(rows[0].top - rows[index].top, event.clientY - y)
      )
      const at = middle(rows[index]) + by
      const above = rows.findIndex((row, i) => i < index && at < middle(row))
      const below = rows.findLastIndex(
        (row, i) => i > index && at > middle(row)
      )
      setDrag({
        from: index,
        to: above >= 0 ? above : below >= 0 ? below : index,
        by,
      })
    },
    onPointerUp: drop,
    onPointerCancel: () => {
      held.current = null
      setDrag(null)
    },
  })

  const styleOf = (index: number): CSSProperties | undefined => {
    if (!drag) return undefined
    const { from, to, by } = drag
    if (index === from)
      return {
        transform: `translateY(${by}px)`,
        zIndex: 1,
        position: "relative",
      }
    const aside =
      index > from && index <= to
        ? -height
        : index < from && index >= to
          ? height
          : 0
    return {
      transform: `translateY(${aside}px)`,
      transition: "transform 150ms ease",
    }
  }

  return { list, handle, styleOf, dragged: drag?.from ?? null }
}
