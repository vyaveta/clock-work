"use client"

import { useRef, useState } from "react"
import { PauseIcon, PlayIcon } from "lucide-react"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { clockOf } from "../lib/wave"

/** Only one is heard at a time. */
let playing: HTMLAudioElement | null = null

/** The bars of a voice message, filled up to where it is. */
export function Wave({
  wave,
  share = 1,
  className,
}: {
  wave: number[]
  /** How much of it was heard, 0 to 1. */
  share?: number
  className?: string
}) {
  return (
    <span aria-hidden className={cn("flex h-7 items-center gap-px", className)}>
      {wave.map((level, at) => (
        <span
          key={at}
          className={cn(
            "min-w-px flex-1 rounded-full bg-current transition-opacity",
            at / wave.length < share ? "opacity-90" : "opacity-35"
          )}
          style={{ height: `${Math.max(10, level)}%` }}
        />
      ))}
    </span>
  )
}

/** A voice message that can be played again. */
export function VoiceBubble({
  src,
  seconds,
  wave,
}: {
  src: string
  seconds: number
  wave: number[]
}) {
  const sound = useRef<HTMLAudioElement>(null)
  const [isOn, setOn] = useState(false)
  const [at, setAt] = useState(0)
  const toggle = () => {
    const audio = sound.current
    if (!audio) return
    if (!audio.paused) return audio.pause()
    if (playing && playing !== audio) playing.pause()
    playing = audio
    audio.play().catch((error: Error) => {
      if (error.name !== "AbortError")
        toast.error("That voice message can't be played here.")
    })
  }
  return (
    <div className="flex w-60 max-w-full items-center gap-2.5">
      <audio
        ref={sound}
        src={src}
        preload="none"
        onPlay={() => setOn(true)}
        onPause={() => setOn(false)}
        onEnded={() => setAt(0)}
        onTimeUpdate={(event) => setAt(event.currentTarget.currentTime)}
      />
      <button
        type="button"
        onClick={toggle}
        aria-label={isOn ? "Pause the voice message" : "Play the voice message"}
        className="flex size-9 shrink-0 items-center justify-center rounded-full bg-current/15 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {isOn ? (
          <PauseIcon className="size-4 fill-current" />
        ) : (
          <PlayIcon className="size-4 translate-x-px fill-current" />
        )}
      </button>
      <Wave
        wave={wave}
        share={at ? at / Math.max(seconds, 0.1) : 0}
        className="min-w-0 flex-1"
      />
      <span className="w-8 shrink-0 text-right text-xs tabular-nums opacity-80">
        {clockOf(at || seconds)}
      </span>
    </div>
  )
}
