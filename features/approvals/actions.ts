"use server"

import z from "zod"
import { MAX_COMMENT, MAX_CONTENT } from "@/features/executions/components/approval/config"
import { DecisionError, decideApproval } from "./server/approvals"
import { hashToken } from "./server/token"

const input = z.object({
    token: z.string().min(1).max(200),
    approve: z.boolean(),
    content: z.string().max(MAX_CONTENT).optional(),
    comment: z.string().max(MAX_COMMENT).optional(),
})

/**
 * Answers the request an emailed link points to. No sign-in: the link's token is the permission.
 * It runs only when a button is pressed, so mail scanners that open links can't approve anything.
 */
export async function answerByLink(values: z.input<typeof input>): Promise<{ error?: string }> {
    const parsed = input.safeParse(values)
    if (!parsed.success) return { error: "That answer couldn't be read. Reload the page and try again." }
    const { token, ...answer } = parsed.data
    try {
        await decideApproval({ tokenHash: hashToken(token) }, answer, "email")
        return {}
    } catch (error) {
        if (error instanceof DecisionError) return { error: error.message }
        console.error("Could not answer an approval by link", error)
        return { error: "Something went wrong. Try again in a moment." }
    }
}
