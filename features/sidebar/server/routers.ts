import z from "zod"
import prisma from "@/lib/db"
import { hiddenPages } from "@/lib/page-access"
import { adminProcedure, createTRPCRouter } from "@/trpc/init"
import { HIDEABLE_IDS } from "../lib/pages"

/** Which pages are hidden from everyone but admins. Only an admin can see or change that. */
export const pagesRouter = createTRPCRouter({
  hidden: adminProcedure.query(() => hiddenPages()),

  setHidden: adminProcedure
    // Only pages from the list, so the ones people can't do without can't be hidden.
    .input(z.object({ page: z.enum(HIDEABLE_IDS), hidden: z.boolean() }))
    .mutation(async ({ input: { page, hidden } }) => {
      if (hidden)
        await prisma.hiddenPage.upsert({
          where: { page },
          create: { page },
          update: {},
        })
      else await prisma.hiddenPage.deleteMany({ where: { page } })
      return { page, hidden }
    }),
})
