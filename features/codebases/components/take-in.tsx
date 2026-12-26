"use client"

import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Meter } from "@/features/learning/components/figures"
import {
  fitted,
  fromInput,
  gather,
  together,
  type Draft,
  type Entry,
  type Progress,
} from "../client/gather"
import { filesText } from "../lib/say"
import type { Known } from "../lib/update"
import { AddCode } from "./add-code"
import { Review, type Chosen } from "./review"

/** Choosing code, reading it on this computer, and looking it over. What was decided goes to `onReady`. */
export function TakeIn({
  title,
  known = null,
  missing = [],
  isBusy,
  onReady,
}: {
  title?: string
  /** What is in the codebase already. Null: it is a new one. */
  known?: Known[] | null
  /** What its code asks for that isn't there. */
  missing?: string[]
  isBusy: boolean
  onReady: (chosen: Chosen) => void
}) {
  const [draft, setDraft] = useState<Draft | null>(null)
  const [progress, setProgress] = useState<Progress | null>(null)
  const stopping = useRef<AbortController | null>(null)
  const more = useRef<HTMLInputElement>(null)
  useEffect(() => () => stopping.current?.abort(), [])

  const take = (next: Draft, before: Draft | null) => {
    const own = known ? fitted(next, known, missing) : next
    setDraft(before ? together(before, own) : own)
  }

  const read = async (entries: Entry[], before: Draft | null = null) => {
    stopping.current?.abort()
    const stop = new AbortController()
    stopping.current = stop
    setProgress({ found: 0, read: 0 })
    let last = 0
    try {
      const next = await gather(entries, {
        signal: stop.signal,
        onProgress: (now) => {
          // Thousands of files a second are too many to draw.
          if (performance.now() - last < 100) return
          last = performance.now()
          setProgress(now)
        },
      })
      if (stopping.current === stop) take(next, before)
    } catch (error) {
      if (!stop.signal.aborted)
        toast.error("That couldn't be read", {
          description:
            error instanceof Error && error.name !== "NotFoundError"
              ? "Your browser may not be allowed to open it. Choose it again."
              : "It isn't there any more. Choose it again.",
        })
    } finally {
      if (stopping.current === stop) setProgress(null)
    }
  }

  if (progress)
    return (
      <section className="space-y-3 rounded-xl border bg-card p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <p role="status" className="text-sm font-medium">
            Reading {progress.found ? filesText(progress.found) : "it"} on this
            computer
          </p>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => stopping.current?.abort()}
          >
            Stop
          </Button>
        </div>
        <Meter
          value={progress.read}
          max={Math.max(progress.found, 1)}
          label="Files read"
          className="h-1.5"
        />
      </section>
    )
  if (!draft)
    return (
      <AddCode
        title={title}
        onEntries={(entries) => void read(entries)}
        onDraft={(next) => take(next, null)}
      />
    )
  return (
    <>
      <Review
        // Its folders and its name are others.
        key={`${draft.folder} ${draft.files.length}`}
        draft={draft}
        known={known}
        isBusy={isBusy}
        onReady={onReady}
        onCancel={() => setDraft(null)}
        onMore={draft.folder === null ? () => more.current?.click() : null}
      />
      <input
        ref={more}
        type="file"
        multiple
        hidden
        onChange={(event) => {
          const files = [...(event.target.files ?? [])]
          event.target.value = ""
          if (files.length) void read(fromInput(files), draft)
        }}
      />
    </>
  )
}
