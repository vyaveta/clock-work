import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { FIRST_PAYMENTS } from "@/features/admin/payments-query"
import { PaymentsPanel } from "@/features/admin/components/payments-panel"
import { isAdmin } from "@/lib/account-policy"
import { requireAuth } from "@/lib/auth-utils"
import { HydrateClient, prefetch, trpc } from "@/trpc/server"

export const metadata: Metadata = { title: "Payments" }

const AdminPaymentsPage = async () => {
    const session = await requireAuth()
    // For anyone else the page doesn't exist.
    if (!await isAdmin(session.user.id)) notFound()

    prefetch(trpc.admin.paymentSummary.queryOptions())
    prefetch(trpc.admin.payments.queryOptions(FIRST_PAYMENTS))

    return (
        <HydrateClient>
            <PaymentsPanel />
        </HydrateClient>
    )
}

export default AdminPaymentsPage
