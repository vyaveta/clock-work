"use client"

import { useEffect, useRef } from "react"
import { cn } from "@/lib/utils"
import { currentLevel } from "../client/audio"
import type { Phase } from "../client/session"

const still = () =>
  document.documentElement.dataset.motion === "reduce" ||
  window.matchMedia("(prefers-reduced-motion: reduce)").matches

/** The browser's own ears and voice don't say how loud it is, so the orb moves as if someone were talking. */
const pretend = (time: number) =>
  0.28 + 0.16 * Math.sin(time / 170) * Math.sin(time / 430)

/**
 * Pika's face. It breathes while it waits, moves with the voice it hears or speaks in, and turns while it thinks.
 * Its looks are in globals.css; `--level` is how loud it is right now.
 */
export function Orb({
  phase = "idle",
  className,
}: {
  phase?: Phase
  className?: string
}) {
  const orb = useRef<HTMLSpanElement>(null)
  const moving = phase === "listening" || phase === "speaking"

  useEffect(() => {
    const element = orb.current
    if (!element || !moving || still()) return
    let frame = 0
    let shown = 0
    const draw = (time: number) => {
      const heard = currentLevel()
      const level = heard === null ? pretend(time) : Math.min(1, heard * 4.5)
      // Quick to rise and slow to fall, as a meter is.
      shown += (level - shown) * (level > shown ? 0.45 : 0.12)
      element.style.setProperty("--level", shown.toFixed(3))
      frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    return () => {
      cancelAnimationFrame(frame)
      element.style.removeProperty("--level")
    }
  }, [moving])

  return (
    <span
      ref={orb}
      aria-hidden
      data-phase={phase}
      className={cn("pika-orb", className)}
    >
      <span className="pika-orb-glow" />
      <span className="pika-orb-ring" />
      <span className="pika-orb-body">
        <span className="pika-orb-swirl" />
        <span className="pika-orb-swirl" />
        <span className="pika-orb-shine" />
      </span>
    </span>
  )
}
