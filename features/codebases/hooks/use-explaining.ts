"use client"

import { useCallback, useEffect, useSyncExternalStore } from "react"
import { useQueryClient, type QueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import * as api from "../client/api"
import { createExplaining } from "../client/explaining"
import { putNote } from "../client/queries"
import type { Level } from "../types"

/** What an explanation needs of the page. It goes on without it, so the last page that was open counts. */
const page: { client: QueryClient | null; onSwitched: () => void } = {
  client: null,
  onSwitched: () => {},
}

const explaining = createExplaining({
  explain: api.explain,
  explainAll: api.explainAll,
  onNote: (id, note) => page.client && putNote(page.client, id, note),
  onSwitched: () => page.onSwitched(),
  onUnsaved: () =>
    toast.warning("That explanation couldn't be kept in your database.", {
      description: "It is only here until you leave.",
    }),
})

/** Explanations of a codebase that are being written, and how to ask for one. */
export function useExplaining(
  id: string,
  level: Level,
  /** A service has run out, so the page has to look which ones are left. */
  onSwitched: () => void
) {
  const client = useQueryClient()
  useEffect(() => {
    page.client = client
    page.onSwitched = onSwitched
  }, [client, onSwitched])
  return {
    round: useSyncExternalStore(
      explaining.subscribe,
      () => explaining.round(id),
      () => null
    ),
    explain: useCallback(
      (target: string) => void explaining.explain({ id, target, level }),
      [id, level]
    ),
    stop: useCallback(
      (target: string) => explaining.stop({ id, target, level }),
      [id, level]
    ),
    explainEach: useCallback(
      (targets: string[]) => void explaining.explainEach(id, level, targets),
      [id, level]
    ),
    stopRound: useCallback(() => explaining.stopRound(id), [id]),
  }
}

/** What is being written about one thing, or why that didn't work. */
export const useWriting = (id: string, target: string, level: Level) =>
  useSyncExternalStore(
    explaining.subscribe,
    () => explaining.writing({ id, target, level }),
    () => null
  )
