import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { PagesPanel } from "@/features/sidebar/components/pages-panel"
import { isAdmin } from "@/lib/account-policy"
import { requireAuth } from "@/lib/auth-utils"
import { HydrateClient, prefetch, trpc } from "@/trpc/server"

export const metadata: Metadata = { title: "Pages" }

export default async function AdminPagesPage() {
  const session = await requireAuth()
  // For anyone else the page doesn't exist.
  if (!(await isAdmin(session.user.id))) notFound()

  prefetch(trpc.pages.hidden.queryOptions())

  return (
    <HydrateClient>
      <PagesPanel />
    </HydrateClient>
  )
}
