"use client"

import { useEffect, useRef, useState } from "react"
import { useMutation } from "@tanstack/react-query"
import { Textarea } from "@/components/ui/textarea"
import { useTRPC } from "@/trpc/client"
import { PLAN_LIMITS } from "../options"
import type { LearningPlan, Topic, VivaReport } from "../types"
import { saving, type Keep } from "./use-plan"
import { VivaNotes } from "./viva-report"

/** The person's own notes on a topic, saved as they write, and Pika's from their one-on-ones. */
export function NotesTab({
  plan,
  topic,
  reports,
  keep,
}: {
  plan: LearningPlan
  topic: Topic
  /** Pika's, oldest first. */
  reports: VivaReport[]
  keep: Keep
}) {
  const trpc = useTRPC()
  // Null until typed in, so notes that change elsewhere (a Notion sync) still show.
  const [draft, setDraft] = useState<string | null>(null)
  const text = draft ?? topic.notes
  const unsaved = draft !== null && draft !== topic.notes
  const { mutate, isPending, isError } = useMutation(
    trpc.learning.saveNotes.mutationOptions(
      saving(keep, "Could not save your notes")
    )
  )
  const planId = plan.id
  const topicId = topic.id

  useEffect(() => {
    if (!unsaved) return
    const timer = setTimeout(
      () => mutate({ planId, topicId, notes: draft }),
      900
    )
    return () => clearTimeout(timer)
  }, [draft, unsaved, mutate, planId, topicId])

  // Closing the topic before the pause ends still saves.
  const pending = useRef<string | null>(null)
  useEffect(() => {
    pending.current = unsaved ? draft : null
  }, [draft, unsaved])
  useEffect(
    () => () => {
      if (pending.current !== null)
        mutate({ planId, topicId, notes: pending.current })
    },
    [mutate, planId, topicId]
  )

  return (
    <div className="space-y-2">
      <Textarea
        value={text}
        onChange={(event) => setDraft(event.target.value)}
        maxLength={PLAN_LIMITS.notes}
        className="min-h-64"
        aria-label={`Notes on ${topic.title}`}
        data-pika="ask"
        placeholder="Your own words, links, snippets… These sync with Notion."
      />
      <p className="text-xs text-muted-foreground" role="status">
        {isPending
          ? "Saving…"
          : isError && unsaved
            ? "Not saved yet"
            : unsaved
              ? "Typing…"
              : text
                ? "Saved"
                : ""}
      </p>
      <VivaNotes reports={reports} />
    </div>
  )
}
