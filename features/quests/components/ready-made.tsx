"use client"

import { ChevronRightIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { useQuests } from "../hooks/use-quests"
import { READY_MADE, readyMade } from "../lib/ready-made"
import { AreaBadge } from "./area"

/** Quests to start from without writing anything. Each opens in the form, where it can be changed first. */
export function ReadyMade({ className }: { className?: string }) {
  const { board, today, write } = useQuests()
  // One that is going on isn't offered again.
  const taken = new Set(
    board.quests
      .filter(({ status }) => status !== "done")
      .map(({ title }) => title)
  )
  return (
    <ul
      className={cn(
        "grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3",
        className
      )}
    >
      {READY_MADE.filter(({ title }) => !taken.has(title)).map(
        ({ id, title, about, area }) => (
          <li key={id}>
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => {
                const draft = readyMade(id, today)
                if (draft) write({ draft })
              }}
              className="flex h-full w-full items-center gap-3 rounded-xl border bg-card p-3 text-left transition-colors outline-none hover:border-primary/60 focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <AreaBadge area={area} />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{title}</span>
                <span className="block text-xs text-muted-foreground">
                  {about}
                </span>
              </span>
              <ChevronRightIcon
                aria-hidden
                className="size-4 shrink-0 text-muted-foreground"
              />
            </button>
          </li>
        )
      )}
    </ul>
  )
}
