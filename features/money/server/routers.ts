import { TRPCError } from "@trpc/server"
import z from "zod"
import { LearningError } from "@/features/learning/server/errors"
import { adminProcedure, createTRPCRouter, pageProcedure } from "@/trpc/init"
import { createKey, listKeys, revokeKey } from "../api/keys"
import { MONEY_PAGE } from "../options"
import { moneyOverview } from "./home"

/** What the app itself knows about someone's money: which database it is in. The rest is app/api/campaign/money. */
export const moneyRouter = createTRPCRouter({
  overview: pageProcedure(MONEY_PAGE).query(({ ctx }) =>
    moneyOverview(ctx.auth.user.id)
  ),
  /** The keys other apps use. Every admin has their own, for their own payments. */
  keys: createTRPCRouter({
    list: adminProcedure.query(({ ctx }) => listKeys(ctx.auth.user.id)),
    create: adminProcedure
      .input(
        z.object({
          name: z.string().trim().min(1, "Give the key a name.").max(60),
          canWrite: z.boolean(),
          days: z.number().int().min(1).max(3650).nullable(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        try {
          return await createKey(ctx.auth.user.id, input)
        } catch (error) {
          if (error instanceof LearningError)
            throw new TRPCError({ code: "FORBIDDEN", message: error.message })
          throw error
        }
      }),
    revoke: adminProcedure
      .input(z.object({ id: z.string().max(100) }))
      .mutation(({ ctx, input }) => revokeKey(ctx.auth.user.id, input.id)),
  }),
})
