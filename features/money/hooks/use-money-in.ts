"use client"

import { useQuery } from "@tanstack/react-query"
import type { CredentialType } from "@/lib/generated/prisma/enums"
import { useTRPC } from "@/trpc/client"

/** Whether someone's payments are in the database behind a credential. Never for any other kind. */
export function useMoneyIn({
  id,
  type,
}: {
  id: string
  type: CredentialType
}): boolean {
  const trpc = useTRPC()
  const { data } = useQuery(
    trpc.money.overview.queryOptions(undefined, {
      enabled: type === "VECTOR_DB",
    })
  )
  return Boolean(
    data?.isUsed && data.place.kind === "ready" && data.place.database.id === id
  )
}
