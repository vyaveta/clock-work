import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { AdminTabs } from "@/features/admin/components/admin-tabs"
import { DocsList } from "@/features/docs/components/docs-list"
import { allDocs } from "@/features/docs/server/library"
import { isAdmin } from "@/lib/account-policy"
import { requireAuth } from "@/lib/auth-utils"

export const metadata: Metadata = { title: "Documentation" }

export default async function AdminDocumentationPage() {
  const session = await requireAuth()
  // For anyone else the page doesn't exist.
  if (!(await isAdmin(session.user.id))) notFound()

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
      <header className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight">Admin</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          How everything in Clock Work is set up, used and built. Only admins
          can read this.
        </p>
      </header>
      <AdminTabs />
      <DocsList shelves={await allDocs()} />
    </div>
  )
}
