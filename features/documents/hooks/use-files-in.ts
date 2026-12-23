"use client"

import { useQuery } from "@tanstack/react-query"
import type { CredentialType } from "@/lib/generated/prisma/enums"
import { useTRPC } from "@/trpc/client"

/** How many of someone's files are kept in the database behind a credential. Zero for any other kind. */
export function useFilesIn({
  id,
  type,
}: {
  id: string
  type: CredentialType
}): number {
  const trpc = useTRPC()
  const { data } = useQuery(
    trpc.files.overview.queryOptions(undefined, {
      enabled: type === "VECTOR_DB",
    })
  )
  const address = data?.databases.find((item) => item.id === id)?.address
  if (!data || address === undefined) return 0
  return data.files.filter(
    ({ database, status }) => database === address && status === "ready"
  ).length
}
