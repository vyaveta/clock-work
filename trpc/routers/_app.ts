import { credentialsRouter } from "@/features/credentials/server/routers"
import { createTRPCRouter } from "../init"

import { workflowsRouter } from "@/features/workflows/server/routers"
import { adminRouter } from "@/features/admin/server/routers"
import { profileRouter } from "@/features/profile/server/routers"

export const appRouter = createTRPCRouter({
  workflows: workflowsRouter,
  credentials: credentialsRouter,
  admin: adminRouter,
  profile: profileRouter,
})

// export type definition of API
export type AppRouter = typeof appRouter
