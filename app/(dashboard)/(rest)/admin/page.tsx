import { notFound } from "next/navigation"
import { AdminPanel } from "@/features/admin/components/admin-panel"
import { isAdmin } from "@/lib/account-policy"
import { requireAuth } from "@/lib/auth-utils"
import { HydrateClient, prefetch, trpc } from "@/trpc/server"
import type { Metadata } from "next"

export const metadata: Metadata = { title: "Admin" }

const Admin = async () => {
    const session = await requireAuth()
    // For anyone else the page doesn't exist.
    if (!await isAdmin(session.user.id)) notFound()

    prefetch(trpc.admin.overview.queryOptions())

    return (
        <HydrateClient>
            <AdminPanel />
        </HydrateClient>
    )
}

export default Admin
