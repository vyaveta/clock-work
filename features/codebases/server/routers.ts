import { createTRPCRouter, protectedProcedure } from "@/trpc/init"
import { placeOf } from "./home"

/** What the app itself knows about someone's codebases. Whatever goes to their own database is a route handler instead. */
export const codebasesRouter = createTRPCRouter({
  overview: protectedProcedure.query(({ ctx }) => placeOf(ctx.auth.user.id)),
})
