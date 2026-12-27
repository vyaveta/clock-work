"use client"

import { useEffect, useRef, useState } from "react"
import { cn } from "@/lib/utils"
import { makeWayFor } from "@/features/pika/client/panel"
import type { LiveState } from "../client/connection"

/** How long it stays after the last thing Pika did. */
const STAYS_MS = 4_000

/**
 * Pika's cursor over the website, with a ring around what it is about to use. It is drawn here and not in the site, so
 * a site can't see it, move it or make one of its own that lies over it.
 */
export function PikaPointer({
  aim,
  size,
}: {
  aim: NonNullable<LiveState["aim"]>
  size: LiveState["size"]
}) {
  const ring = useRef<HTMLDivElement>(null)
  /** Starts in the middle, so that it can be seen going there. */
  const [there, setThere] = useState(false)
  /** The one that was there for so long that it is gone again. */
  const [old, setOld] = useState<typeof aim | null>(null)

  useEffect(() => {
    const frame = requestAnimationFrame(() => setThere(true))
    const timer = setTimeout(() => setOld(aim), STAYS_MS)
    // The panel can lie over it.
    if (ring.current) makeWayFor(ring.current)
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(timer)
    }
  }, [aim])

  const { x, y, width, height, pressed } = aim
  const across = (value: number) => `${(value / size.width) * 100}%`
  const down = (value: number) => `${(value / size.height) * 100}%`
  const at = there
    ? { left: across(x + width / 2), top: down(y + height / 2) }
    : { left: "50%", top: "50%" }
  return (
    <div
      aria-hidden
      data-pika="hidden"
      className={cn(
        "pointer-events-none absolute inset-0 overflow-hidden transition-opacity duration-300",
        old === aim && "opacity-0"
      )}
    >
      <div
        ref={ring}
        className={cn(
          "absolute rounded-md ring-3 ring-primary transition-[opacity,background-color] duration-200",
          pressed ? "bg-primary/25" : "bg-primary/5"
        )}
        style={{
          left: across(x),
          top: down(y),
          width: across(width),
          height: down(height),
        }}
      />
      <div
        className="absolute transition-[left,top] duration-250 ease-out motion-reduce:transition-none"
        style={at}
      >
        <svg
          viewBox="0 0 24 24"
          className={cn(
            "size-7 fill-primary stroke-background drop-shadow-md transition-transform duration-150",
            pressed && "scale-80"
          )}
        >
          <path d="M4 3l16 7.5-6.8 2.2L10.5 20z" strokeWidth="1.5" />
        </svg>
        <span className="ml-5 block w-fit rounded-full bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground shadow-md">
          Pika
        </span>
      </div>
    </div>
  )
}
