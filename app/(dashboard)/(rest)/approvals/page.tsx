import type { Metadata } from "next"
import { ApprovalsView } from "@/features/approvals/components/approvals-view"
import { requirePage } from "@/lib/page-access"

export const metadata: Metadata = { title: "Approvals" }

export default async function ApprovalsPage() {
    await requirePage("/approvals")

    return (
        <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
            <header>
                <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Approvals</h1>
                <p className="mt-1 text-sm text-muted-foreground">
                    Workflows paused at an Approval step, waiting for your yes or no.
                </p>
            </header>
            <ApprovalsView />
        </div>
    )
}
