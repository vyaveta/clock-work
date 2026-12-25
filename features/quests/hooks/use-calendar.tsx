"use client"

import { useState } from "react"
import { toast } from "sonner"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { getGoogleAccess } from "@/features/google/actions"
import { GoogleAccountPanel } from "@/features/google/components/google-account-panel"
import type { BoardStore } from "../client/board"
import { asksToConnect } from "../lib/calendar"
import type { Quest } from "../types"
import type { Quests } from "./use-quests"

/** Quests that go in as soon as Google is connected. */
interface Waiting {
  quests: Quest[]
  /** What Google said, where it was connected already and refused all the same. */
  problem?: string
  /** The connection that was refused has been looked at. The next one is a new one. */
  seen?: boolean
}

/** Putting quests into Google Calendar and taking them out. `dialog` asks to connect Google, where that is missing. */
export function useCalendar(store: BoardStore) {
  const [busy, setBusy] = useState<Quests["calendar"]["busy"]>(null)
  const [waiting, setWaiting] = useState<Waiting | null>(null)
  // What it says stays on the screen while the window closes.
  const [last, setLast] = useState(waiting)
  if (waiting && waiting !== last) setLast(waiting)

  async function run(quests: Quest[]) {
    let problem: string | null = null
    let isOut = false
    for (const [done, { id }] of quests.entries()) {
      setBusy({ done, of: quests.length })
      const answer = await store.calendar(id, true)
      // Why was said already.
      if (!answer) return setBusy(null)
      problem ??= answer.problem
      // Google took nothing of it, and the next one would have the same trouble.
      isOut = problem !== null && !answer.quest.calendar
      if (isOut) break
    }
    setBusy(null)
    if (problem && asksToConnect(problem))
      return setWaiting({ quests, problem })
    if (problem && isOut)
      return void toast.error("That didn't work", { description: problem })
    const what =
      quests.length === 1
        ? `“${quests[0].title}” is`
        : `${quests.length} quests are`
    if (problem)
      toast.warning(`${what} in your calendar, but not all of it`, {
        description: problem,
      })
    else
      toast.success(`${what} in your Google Calendar`, {
        description: "It follows when you change something here.",
        action: {
          label: "Open it",
          onClick: () =>
            window.open("https://calendar.google.com/calendar", "_blank"),
        },
      })
  }

  const calendar: Quests["calendar"] = {
    busy,
    async add(quests) {
      if (busy || !quests.length) return
      setBusy({ done: 0, of: quests.length })
      const access = await getGoogleAccess().catch(() => null)
      setBusy(null)
      if (access && !access.calendar) return setWaiting({ quests })
      await run(quests)
    },
    async takeOut({ id, title }) {
      if (busy) return
      setBusy({ done: 0, of: 1 })
      const answer = await store.calendar(id, false)
      setBusy(null)
      if (!answer) return
      if (answer.problem)
        toast.warning("Some events may still be in your calendar", {
          description: answer.problem,
        })
      else toast.success(`“${title}” is out of your calendar`)
    },
  }

  const dialog = (
    <Dialog
      open={waiting !== null}
      onOpenChange={(open) => !open && setWaiting(null)}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Connect Google Calendar</DialogTitle>
          <DialogDescription>
            {last?.problem ??
              "Your quests go in as soon as it is connected. Clock Work only changes the events it makes for them."}
          </DialogDescription>
        </DialogHeader>
        <GoogleAccountPanel
          need="calendar"
          onAccess={(access) => {
            if (!access.calendar || !waiting) return
            if (waiting.problem && !waiting.seen)
              return setWaiting({ ...waiting, seen: true })
            setWaiting(null)
            void run(waiting.quests)
          }}
        />
      </DialogContent>
    </Dialog>
  )
  return { calendar, dialog }
}
