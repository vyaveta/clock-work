"use client"

import Link from "next/link"
import { cn } from "@/lib/utils"
import { useComputers } from "../hooks/use-computers"

/** In a step that needs the person's own computer: whether there is one, and where to connect it. */
export function ComputerNote({ enabled }: { enabled: boolean }) {
  const { data } = useComputers({ enabled })
  if (!data) return null
  const { computers } = data
  const on = computers.find((computer) => computer.on)
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
      <span
        className={cn(
          "size-1.5 shrink-0 rounded-full",
          on ? "bg-emerald-500" : "bg-amber-500"
        )}
      />
      {on ? (
        <span>
          <span data-pika="private">{on.name}</span> is on.
        </span>
      ) : (
        <>
          <span>
            {computers.length
              ? "Your computer is off right now."
              : "You haven't connected a computer, so for now these boards are left out."}
          </span>
          {/* In a tab of its own: what was changed in the workflow isn't saved yet. */}
          <Link
            href="/settings#computers"
            target="_blank"
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            {computers.length ? "How to start it" : "Connect my computer"}
          </Link>
        </>
      )}
    </p>
  )
}
