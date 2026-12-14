import type { Metadata } from "next"
import Image from "next/image"
import { LinkApproval } from "@/features/approvals/components/link-approval"
import { findApprovalByToken } from "@/features/approvals/server/approvals"

// The address itself is the permission to answer: keep it out of search engines and Referer headers.
export const metadata: Metadata = {
    title: "Approval request",
    robots: { index: false, follow: false },
    referrer: "no-referrer",
}

/** Opened from the link in an Approval step's email. No sign-in needed. */
export default async function ApprovePage({ params }: { params: Promise<{ token: string }> }) {
    const { token } = await params
    const request = await findApprovalByToken(token)

    return (
        <main className="flex min-h-svh items-center justify-center bg-muted p-4 md:p-10">
            <div className="flex w-full max-w-xl flex-col gap-6">
                <Image src="/logos/full-logo.svg" alt="Clock Work" width={120} height={50} className="self-center" />
                <LinkApproval
                    token={token}
                    request={request && {
                        workflow: request.workflow.name,
                        title: request.title,
                        details: request.details,
                        content: request.content,
                        editable: request.editable,
                        status: request.status,
                        comment: request.comment,
                        expiresAt: request.expiresAt,
                    }}
                />
            </div>
        </main>
    )
}
