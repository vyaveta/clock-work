import { TRPCError } from "@trpc/server"
import z from "zod"
import { MAX_COMMENT, MAX_CONTENT } from "@/features/executions/components/approval/config"
import { createTRPCRouter, pageProcedure, protectedProcedure } from "@/trpc/init"
import { DecisionError, countPendingApprovals, decideApproval, listApprovals } from "./approvals"

/** The Approvals page: the signed-in user's own requests. */
export const approvalsRouter = createTRPCRouter({
    list: pageProcedure("/approvals").query(({ ctx }) => listApprovals(ctx.auth.user.id)),

    pendingCount: protectedProcedure.query(({ ctx }) => countPendingApprovals(ctx.auth.user.id)),

    decide: pageProcedure("/approvals")
        .input(z.object({ id: z.string(), approve: z.boolean(), content: z.string().max(MAX_CONTENT).optional(), comment: z.string().max(MAX_COMMENT).optional() }))
        .mutation(async ({ ctx, input }) => {
            try {
                return await decideApproval({ id: input.id, userId: ctx.auth.user.id }, input, "app")
            } catch (error) {
                if (error instanceof DecisionError) throw new TRPCError({ code: "BAD_REQUEST", message: error.message })
                throw error
            }
        }),
})
