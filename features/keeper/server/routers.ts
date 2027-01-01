import { createTRPCRouter, pageProcedure } from "@/trpc/init"
import { KEEPER_PAGE } from "../options"
import { keeperOverview } from "./service"

/** What the app itself knows about someone's vault: which database it is in. The rest is app/api/secret-keeper. */
export const keeperRouter = createTRPCRouter({
  overview: pageProcedure(KEEPER_PAGE).query(({ ctx }) =>
    keeperOverview(ctx.auth.user.id)
  ),
})
