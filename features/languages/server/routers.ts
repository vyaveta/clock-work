import z from "zod"
import { localDay } from "@/features/learning/lib/dates"
import { createTRPCRouter, pageProcedure } from "@/trpc/init"
import { coursesOf, wordsOf } from "./service"

/** Quick reads. Whatever changes something, or asks the free sources, is a route handler instead. */

/** Words on one page of the list. */
const PAGE = 50

export const languagesRouter = createTRPCRouter({
  /** The languages someone learns, with how many words are due and new by day. */
  list: pageProcedure("/campaigns/learning/languages").query(({ ctx }) =>
    coursesOf(ctx.auth.user.id, localDay())
  ),

  /** Their words in a language, a page at a time. */
  words: pageProcedure("/campaigns/learning/languages")
    .input(
      z.object({
        language: z.string().min(1).max(20),
        query: z.string().trim().max(60).default(""),
        standing: z.enum(["new", "learning", "known"]).nullable(),
        page: z.int().min(0).max(1000).default(0),
      })
    )
    .query(({ ctx, input: { language, query, standing, page } }) =>
      wordsOf(ctx.auth.user.id, language, {
        query,
        standing,
        skip: page * PAGE,
        limit: PAGE,
      })
    ),
})
