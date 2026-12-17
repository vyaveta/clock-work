import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { AnnouncementsPanel } from "@/features/admin/components/announcements-panel"
import { isAdmin } from "@/lib/account-policy"
import { requireAuth } from "@/lib/auth-utils"
import { HydrateClient, prefetch, trpc } from "@/trpc/server"

export const metadata: Metadata = { title: "What's new" }

const AdminAnnouncementsPage = async () => {
    const session = await requireAuth()
    // For anyone else the page doesn't exist.
    if (!await isAdmin(session.user.id)) notFound()

    prefetch(trpc.announcements.list.queryOptions())
    prefetch(trpc.announcements.audience.queryOptions())

    return (
        <HydrateClient>
            <AnnouncementsPanel />
        </HydrateClient>
    )
}

export default AdminAnnouncementsPage
