import { TRPCError } from "@trpc/server"
import z from "zod"
import { makeTicket } from "@/features/live-browser/ticket"
import {
  createTRPCRouter,
  adminProcedure,
  protectedProcedure,
} from "@/trpc/init"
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

  /** Opens the live browser on the computer the admin is at (features/live-browser). Without a ticket nobody can. */
  liveTicket: adminProcedure.mutation(({ ctx }) => ({
    ticket: makeTicket(ctx.auth.user.id),
  })),

  unlink: protectedProcedure
    .input(own)
    .mutation(({ ctx, input }) =>
      said(unlinkComputer(ctx.auth.user.id, input.id))
    ),
})
