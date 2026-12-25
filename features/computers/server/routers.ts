import { TRPCError } from "@trpc/server"
import z from "zod"
import { createTRPCRouter, protectedProcedure } from "@/trpc/init"
import {
  checkComputer,
  listComputers,
  startLink,
  unlinkComputer,
} from "./computers"
import { ComputerError } from "./error"

const own = z.object({ id: z.string().min(1).max(60) })

/** What a ComputerError says is meant for the person, so it is shown as it is. */
async function said<T>(work: Promise<T>) {
  try {
    return await work
  } catch (error) {
    if (error instanceof ComputerError)
      throw new TRPCError({
        code: error.status === 404 ? "NOT_FOUND" : "BAD_REQUEST",
        message: error.message,
      })
    throw error
  }
}

/** Your computers, in Settings: the signed-in person's own, and nobody else's. */
export const computersRouter = createTRPCRouter({
  list: protectedProcedure.query(({ ctx }) => listComputers(ctx.auth.user.id)),

  startLink: protectedProcedure.mutation(({ ctx }) =>
    said(startLink(ctx.auth.user.id))
  ),

  check: protectedProcedure
    .input(own)
    .mutation(({ ctx, input }) =>
      said(checkComputer(ctx.auth.user.id, input.id))
    ),

  unlink: protectedProcedure
    .input(own)
    .mutation(({ ctx, input }) =>
      said(unlinkComputer(ctx.auth.user.id, input.id))
    ),
})
