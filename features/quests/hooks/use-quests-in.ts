"use client"

import { useQuery } from "@tanstack/react-query"
import type { CredentialType } from "@/lib/generated/prisma/enums"
import { useTRPC } from "@/trpc/client"

/** Whether someone's quests are kept in the database behind a credential. Never for any other kind. */
export function useQuestsIn({
  id,
  type,
}: {
  id: string
  type: CredentialType
}): boolean {
  const trpc = useTRPC()
  const { data } = useQuery(
    trpc.quests.overview.queryOptions(undefined, {
      enabled: type === "VECTOR_DB",
    })
  )
  return Boolean(
    data?.isUsed && data.place.kind === "ready" && data.place.database.id === id
  )
}
