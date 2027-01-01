import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { AdminTabs } from "@/features/admin/components/admin-tabs"
import { ApiView } from "@/features/money/components/api-view"
import { moneyOverview } from "@/features/money/server/home"
import { isAdmin } from "@/lib/account-policy"
import { requireAuth } from "@/lib/auth-utils"

export const metadata: Metadata = { title: "API" }

export default async function AdminApiPage() {
  const session = await requireAuth()
  // For anyone else the page doesn't exist.
  if (!(await isAdmin(session.user.id))) notFound()
  const { place } = await moneyOverview(session.user.id)

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
      <header className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight">Admin</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          What other apps can reach, with which keys, and how. Only admins can
          see this and make keys.
        </p>
      </header>
      <AdminTabs />
      <ApiView isConnected={place.kind === "ready"} />
    </div>
  )
}
