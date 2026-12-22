"use client"

import { useCallback } from "react"
import {
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query"
import { toast } from "sonner"
import { useTRPC } from "@/trpc/client"
import type { LearningPlan } from "../types"

/** The plan on screen, and `keep` to show a newer copy the server answered with. */
export function usePlan(initial: LearningPlan) {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const { data: plan } = useQuery(
    trpc.learning.get.queryOptions(
      { planId: initial.id },
      { initialData: initial }
    )
  )
  const keep = useCallback(
    (next: LearningPlan) => keepPlan(queryClient, trpc, next),
    [queryClient, trpc]
  )
  return { plan, keep }
}

/** Puts a newer copy of a plan everywhere it is shown. */
export function keepPlan(
  queryClient: QueryClient,
  trpc: ReturnType<typeof useTRPC>,
  next: LearningPlan
) {
  // Answers can arrive out of order: an older copy never replaces a newer one.
  queryClient.setQueryData(
    trpc.learning.get.queryKey({ planId: next.id }),
    (old) => (old && old.version > next.version ? old : next)
  )
  void queryClient.invalidateQueries(trpc.learning.activity.queryFilter())
  void queryClient.invalidateQueries(trpc.learning.list.queryFilter())
}

export type Keep = (plan: LearningPlan) => void

/** What every change to a plan does: show the new plan, or say what went wrong. */
export const saving = (keep: Keep, failed: string) => ({
  onSuccess: (plan: LearningPlan) => keep(plan),
  onError: (error: { message: string }) => {
    toast.error(failed, { description: error.message })
  },
})
