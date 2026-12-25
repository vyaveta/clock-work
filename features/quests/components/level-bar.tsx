"use client"

import { useState } from "react"
import { AwardIcon, FlameIcon, TrophyIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Meter } from "@/features/learning/components/figures"
import { cn } from "@/lib/utils"
import { useQuests } from "../hooks/use-quests"
import {
  badgesOf,
  hasBadge,
  levelOf,
  streakOf,
  type Badge,
  type Level,
} from "../lib/game"

/** The number of a level, on its medal. */
export function Medal({
  level,
  className,
}: {
  level: number
  className?: string
}) {
  return (
    <span
      className={cn(
        "relative flex size-12 shrink-0 items-center justify-center",
        className
      )}
    >
      <span
        aria-hidden
        className="absolute inset-1.5 rotate-45 rounded-lg bg-primary shadow-sm"
      />
      <span className="relative font-semibold text-primary-foreground">
        {level}
      </span>
    </span>
  )
}

export function LevelMeter({ level }: { level: Level }) {
  const { into, needs } = level
  return (
    <>
      <Meter
        value={into}
        max={needs}
        label={`Points towards level ${level.level + 1}`}
      />
      <p className="mt-1 text-xs text-muted-foreground">
        {into} of {needs} XP to level {level.level + 1}
      </p>
    </>
  )
}

function Badges({ badges }: { badges: Badge[] }) {
  return (
    <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {badges.map((badge) => {
        const { id, label, about, have, of } = badge
        const won = hasBadge(badge)
        return (
          <li
            key={id}
            className={cn(
              "flex items-center gap-3 rounded-lg border p-2.5",
              won ? "border-primary/40 bg-primary/5" : "border-dashed"
            )}
          >
            <span
              className={cn(
                "flex size-9 shrink-0 items-center justify-center rounded-full",
                won
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground"
              )}
            >
              <AwardIcon aria-hidden className="size-4.5" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-medium">{label}</span>
              <span className="block text-xs text-muted-foreground">
                {about}
                {won ? <span className="sr-only"> (yours)</span> : null}
                {!won && of > 1 && ` · ${have} of ${of}`}
              </span>
            </span>
          </li>
        )
      })}
    </ul>
  )
}

/** How the game stands: the level, the days in a row and the badges. */
export function LevelBar() {
  const { board, today } = useQuests()
  const [showing, setShowing] = useState(false)
  const level = levelOf(board.totals.xp)
  const streak = streakOf(board.days, today)
  const badges = badgesOf(board.totals, streak)
  const won = badges.filter(hasBadge).length
  const { quests } = board.totals
  return (
    <section
      aria-label="Your level"
      className="flex flex-wrap items-center gap-x-8 gap-y-4 rounded-xl border bg-card p-4 sm:px-5"
    >
      <div className="flex min-w-0 flex-1 basis-72 items-center gap-4">
        <Medal level={level.level} />
        <div className="min-w-0 flex-1">
          <p className="mb-1.5 text-sm">
            <span className="font-medium">Level {level.level}</span>{" "}
            <span className="text-muted-foreground">{level.title}</span>
          </p>
          <LevelMeter level={level} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="flex items-center gap-2.5">
          <FlameIcon
            aria-hidden
            className={cn(
              "size-6 shrink-0",
              streak.current ? "text-chart-4" : "text-muted-foreground"
            )}
          />
          <div>
            <p className="text-sm font-medium">
              {streak.current} day{streak.current === 1 ? "" : "s"} in a row
            </p>
            <p className="text-xs text-muted-foreground">
              {streak.today
                ? "Safe for today"
                : streak.current
                  ? "One thing today keeps it"
                  : "Do one thing to start"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2.5">
          <TrophyIcon
            aria-hidden
            className={cn(
              "size-5.5 shrink-0",
              quests ? "text-chart-3" : "text-muted-foreground"
            )}
          />
          <div>
            <p className="text-sm font-medium">
              {quests} quest{quests === 1 ? "" : "s"} done
            </p>
            <p className="text-xs text-muted-foreground">
              {board.totals.deeds} thing{board.totals.deeds === 1 ? "" : "s"}{" "}
              ticked off
            </p>
          </div>
        </div>
        <Button
          variant="outline"
          size="sm"
          aria-haspopup="dialog"
          onClick={() => setShowing(true)}
        >
          <AwardIcon />
          {won} of {badges.length} badges
        </Button>
      </div>
      <Dialog open={showing} onOpenChange={setShowing}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Your badges</DialogTitle>
            <DialogDescription>
              You have {won} of {badges.length}. Once you have one, it stays.
            </DialogDescription>
          </DialogHeader>
          <Badges badges={badges} />
        </DialogContent>
      </Dialog>
    </section>
  )
}
