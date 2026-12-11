import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { AdminFeedback } from "@/features/feedback/components/admin-feedback"
import { isAdmin } from "@/lib/account-policy"
import { requireAuth } from "@/lib/auth-utils"
import { HydrateClient, prefetch, trpc } from "@/trpc/server"

export const metadata: Metadata = { title: "Feedback reports" }

const AdminFeedbackPage = async () => {
    const session = await requireAuth()
    // For anyone else the page doesn't exist.
    if (!await isAdmin(session.user.id)) notFound()

    prefetch(trpc.feedback.all.queryOptions())

    return (
        <HydrateClient>
            <AdminFeedback />
        </HydrateClient>
    )
}

export default AdminFeedbackPage
