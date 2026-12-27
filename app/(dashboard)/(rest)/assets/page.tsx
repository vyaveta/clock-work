import type { Metadata } from "next"
import { AssetsView } from "@/features/assets/components/assets-view"
import { requirePage } from "@/lib/page-access"

export const metadata: Metadata = { title: "Assets" }

export default async function AssetsPage() {
    await requirePage("/assets")

    return (
        <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
            <header>
                <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Assets</h1>
                <p className="mt-1 text-sm text-muted-foreground">
                    Your pictures, short videos and documents, such as your resume, in folders you choose. An Assets step in a workflow picks one of them or deletes one,
                    for example to post a new picture to Instagram on a schedule.
                </p>
            </header>
            <AssetsView />
        </div>
    )
}
