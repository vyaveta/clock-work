import type { Metadata } from "next"
import { BillingView } from "@/features/billing/components/billing-view"
import { requireAuth } from "@/lib/auth-utils"
import { HydrateClient, prefetch, trpc } from "@/trpc/server"

export const metadata: Metadata = { title: "Billing" }

/** Polar sends people back here after paying, with the checkout's id in the address. */
const BillingPage = async ({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) => {
    await requireAuth()
    const { checkout_id } = await searchParams

    prefetch(trpc.billing.status.queryOptions())

    return (
        <HydrateClient>
            <BillingView returning={typeof checkout_id === "string" && checkout_id.length > 0} />
        </HydrateClient>
    )
}

export default BillingPage
