import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { WaitlistPanel } from "@/features/waitlist/components/waitlist-panel"
import { isAdmin } from "@/lib/account-policy"
import { requireAuth } from "@/lib/auth-utils"
import { HydrateClient, prefetch, trpc } from "@/trpc/server"

export const metadata: Metadata = { title: "Waiting list" }

const AdminWaitlistPage = async () => {
    const session = await requireAuth()
    // For anyone else the page doesn't exist.
    if (!await isAdmin(session.user.id)) notFound()

    prefetch(trpc.waitlist.list.queryOptions())

    return (
        <HydrateClient>
            <WaitlistPanel />
        </HydrateClient>
    )
}

export default AdminWaitlistPage
