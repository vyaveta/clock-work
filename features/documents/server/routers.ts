import z from "zod"
import { createTRPCRouter, pageProcedure } from "@/trpc/init"
import { filesOverview, openFile } from "./service"

/** What the app itself knows about someone's files. Whatever goes to their own database is a route handler instead. */
export const filesRouter = createTRPCRouter({
  overview: pageProcedure("/campaigns/learning/files").query(({ ctx }) =>
    filesOverview(ctx.auth.user.id)
  ),

  get: pageProcedure("/campaigns/learning/files")
    .input(z.object({ id: z.string().min(1).max(64) }))
    .query(({ ctx, input }) => openFile(ctx.auth.user.id, input.id)),
})
