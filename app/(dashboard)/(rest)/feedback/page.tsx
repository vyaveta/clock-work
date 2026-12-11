import type { Metadata } from "next"
import { FeedbackView } from "@/features/feedback/components/feedback-view"
import { requireAuth } from "@/lib/auth-utils"
import { HydrateClient, prefetch, trpc } from "@/trpc/server"

export const metadata: Metadata = { title: "Feedback" }

const Feedback = async () => {
    await requireAuth()
    prefetch(trpc.feedback.mine.queryOptions())

    return (
        <HydrateClient>
            <FeedbackView />
        </HydrateClient>
    )
}

export default Feedback
