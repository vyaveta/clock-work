import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { TRPCError } from "@trpc/server"
import { PublicWorkflowView } from "@/features/explore/components/public-workflow"
import { requirePage } from "@/lib/page-access"
import { getQueryClient, HydrateClient, trpc } from "@/trpc/server"

type Props = { params: Promise<{ publicId: string }> }

/** The workflow, loaded once per request for both the title and the page. Null when it isn't public. */
async function loadWorkflow(publicId: string) {
    try {
        return await getQueryClient().fetchQuery(trpc.explore.get.queryOptions({ publicId }))
    } catch (error) {
        if (error instanceof TRPCError && (error.code === "NOT_FOUND" || error.code === "BAD_REQUEST")) return null
        throw error
    }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
    await requirePage("/explore")
    const workflow = await loadWorkflow((await params).publicId)
    return { title: workflow ? `${workflow.name} · Explore` : "Explore" }
}

export default async function PublicWorkflowPage({ params }: Props) {
    await requirePage("/explore")
    const { publicId } = await params
    if (!await loadWorkflow(publicId)) notFound()

    return (
        <HydrateClient>
            <PublicWorkflowView publicId={publicId} />
        </HydrateClient>
    )
}
