"use client"

import { useCallback, useEffect, useRef } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useTRPC } from "@/trpc/client"
import { embedMore } from "../client/api"
import { keepEmbedding } from "../client/embedding"
import type { FilesOverview } from "../server/service"

/** The person's files, their databases and their limits. While it is shown, unfinished files are finished. */
export function useFiles(initial: FilesOverview) {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const { data } = useQuery(
    trpc.files.overview.queryOptions(undefined, { initialData: initial })
  )
  const refresh = useCallback(
    () =>
      queryClient.invalidateQueries({
        queryKey: trpc.files.overview.queryKey(),
      }),
    [queryClient, trpc]
  )

  // Whatever stopped a file last time may be over: a key was added, or a new day has begun.
  const first = useRef(true)
  useEffect(() => {
    const again = first.current
    first.current = false
    for (const file of data.files)
      if (
        file.status === "ready" &&
        file.connected &&
        file.embedded < file.passages
      )
        void keepEmbedding(file, embedMore, { again })
  }, [data.files])

  return { ...data, refresh }
}
