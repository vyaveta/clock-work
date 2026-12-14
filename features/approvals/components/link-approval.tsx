"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { RelativeTime } from "@/features/executions/components/history/client-bits"
import type { ApprovalStatus } from "@/lib/generated/prisma/enums"
import { answerByLink } from "../actions"
import { ApprovalStatusBadge } from "./approval-status"
import { DecisionForm, type Answer } from "./decision-form"

export type LinkRequest = {
    workflow: string
    title: string
    details: string | null
    content: string | null
    editable: boolean
    status: ApprovalStatus
    comment: string | null
    expiresAt: Date
}

/** What the person who opened an emailed link sees: the request, or how it ended. */
export function LinkApproval({ token, request }: { token: string; request: LinkRequest | null }) {
    const router = useRouter()
    const [answered, setAnswered] = useState<"APPROVED" | "REJECTED" | null>(null)

    if (!request) {
        return (
            <Card>
                <CardHeader>
                    <CardTitle>This link doesn&apos;t work</CardTitle>
                    <CardDescription>It may be incomplete, or the workflow it belonged to has been deleted. A newer email may have replaced it.</CardDescription>
                </CardHeader>
            </Card>
        )
    }

    const status = answered ?? request.status
    const answer = async (values: Answer) => {
        const { error } = await answerByLink({ token, ...values })
        if (error) {
            // Shows how it stands now, in case it was answered or closed somewhere else.
            router.refresh()
            return error
        }
        setAnswered(values.approve ? "APPROVED" : "REJECTED")
        return undefined
    }

    return (
        <Card>
            <CardHeader>
                <CardDescription className="break-words">Workflow “{request.workflow}”</CardDescription>
                <CardTitle className="text-lg break-words">{request.title}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
                {request.details && <p className="text-sm break-words whitespace-pre-wrap text-muted-foreground">{request.details}</p>}
                {status === "PENDING" ? (
                    <>
                        <DecisionForm content={request.content} editable={request.editable} onDecide={answer} />
                        <p className="text-xs text-muted-foreground">This request closes <RelativeTime date={request.expiresAt} />. Anyone with the link can answer it.</p>
                    </>
                ) : (
                    <div role="status" className="space-y-2">
                        <ApprovalStatusBadge status={status} />
                        <p className="text-sm text-muted-foreground">
                            {answered
                                ? "Your answer is in and the workflow is carrying on. You can close this page."
                                : "There is nothing left to do here. You can close this page."}
                        </p>
                        {request.comment && !answered && <p className="text-sm break-words text-muted-foreground">“{request.comment}”</p>}
                    </div>
                )}
            </CardContent>
        </Card>
    )
}
