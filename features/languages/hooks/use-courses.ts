"use client"

import { useCallback } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { useTRPC } from "@/trpc/client"
import { saveSettings, type Settings } from "../client/api"
import type { CourseSummary } from "../types"

/** The languages someone learns. A change to one shows at once and is saved behind the scenes. */
export function useCourses(initial: CourseSummary[]) {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const { data: courses } = useQuery(
    trpc.languages.list.queryOptions(undefined, { initialData: initial })
  )

  const refresh = useCallback(() => {
    void queryClient.invalidateQueries(trpc.languages.list.queryFilter())
    void queryClient.invalidateQueries(trpc.languages.words.queryFilter())
    // Study time counts for the campaign's streak.
    void queryClient.invalidateQueries(trpc.learning.activity.queryFilter())
  }, [queryClient, trpc])

  const change = useCallback(
    async (language: string, settings: Settings) => {
      const key = trpc.languages.list.queryKey()
      await queryClient.cancelQueries({ queryKey: key })
      queryClient.setQueryData(key, (before) =>
        before?.map((course) =>
          course.language === language ? { ...course, ...settings } : course
        )
      )
      try {
        await saveSettings(language, settings)
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : "That could not be saved."
        )
      }
      // A failed change goes back to what is saved.
      refresh()
    },
    [queryClient, refresh, trpc]
  )

  return { courses, refresh, change }
}
