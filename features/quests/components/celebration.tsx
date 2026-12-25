"use client"

import { useState } from "react"
import { AwardIcon, TrophyIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import type { Reward } from "../lib/reward"
import { LevelMeter, Medal } from "./level-bar"

const COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
]
const PIECES = 28

/** Looks thrown, but is the same every time: a golden angle never lines up. */
const PAPER = Array.from({ length: PIECES }, (_, index) => {
  const turn = (index * 137.5) % 360
  return {
    left: `${(index * 61.8) % 100}%`,
    color: COLORS[index % COLORS.length],
    turn: `${turn}deg`,
    after: `${(index % 7) * 70}ms`,
    round: index % 3 === 0,
  }
})

function Confetti() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 overflow-hidden rounded-xl"
    >
      {PAPER.map(({ left, color, turn, after, round }, index) => (
        <span
          key={index}
          className="quest-confetti"
          style={
            {
              left,
              background: color,
              borderRadius: round ? "999px" : "1px",
              animationDelay: after,
              "--turn": turn,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  )
}

/** For something big: a finished quest, or a new level. */
export function Celebration({
  reward,
  onClose,
}: {
  reward: Reward | null
  onClose: () => void
}) {
  // It stays on the screen while the window closes.
  const [last, setLast] = useState(reward)
  if (reward && reward !== last) setLast(reward)
  const shown = reward ?? last
  return (
    <Dialog open={reward !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="justify-items-center gap-5 overflow-hidden px-6 py-8 text-center sm:max-w-sm"
        showCloseButton={false}
      >
        <Confetti />
        {shown && (
          <>
            {shown.finished ? (
              <span className="flex size-16 items-center justify-center rounded-full bg-primary text-primary-foreground">
                <TrophyIcon aria-hidden className="size-8" />
              </span>
            ) : (
              shown.level && (
                <Medal level={shown.level.level} className="size-20 text-2xl" />
              )
            )}
            <div className="space-y-1.5">
              <DialogTitle className="text-xl leading-snug font-semibold">
                {shown.finished
                  ? "Quest complete!"
                  : `Level ${shown.level?.level}!`}
              </DialogTitle>
              <DialogDescription className="break-words">
                {shown.finished
                  ? shown.finished.title
                  : `You are a real ${shown.level?.title.toLowerCase()} now.`}
              </DialogDescription>
            </div>
            <p className="text-2xl font-semibold">+{shown.xp} XP</p>
            {shown.level && (
              <div className="w-full">
                {shown.finished && (
                  <p className="mb-2 font-medium">
                    And you reached level {shown.level.level}:{" "}
                    {shown.level.title}
                  </p>
                )}
                <LevelMeter level={shown.level} />
              </div>
            )}
            {shown.badges.length > 0 && (
              <ul className="space-y-1.5">
                {shown.badges.map(({ id, label, about }) => (
                  <li key={id} className="flex items-center gap-2">
                    <AwardIcon aria-hidden className="size-4 text-primary" />
                    <span className="font-medium">{label}</span>
                    <span className="text-muted-foreground">{about}</span>
                  </li>
                ))}
              </ul>
            )}
            <Button onClick={onClose} className="relative">
              Go on
            </Button>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
