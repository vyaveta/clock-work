import { credentialsRouter } from "@/features/credentials/server/routers"
import { createTRPCRouter } from "../init"

import { workflowsRouter } from "@/features/workflows/server/routers"
import { adminRouter } from "@/features/admin/server/routers"
import { profileRouter } from "@/features/profile/server/routers"
import { executionsRouter } from "@/features/executions/server/routers"
import { exploreRouter } from "@/features/explore/server/routers"
import { peopleRouter } from "@/features/people/server/routers"
import { feedbackRouter } from "@/features/feedback/server/routers"
import { waitlistRouter } from "@/features/waitlist/server/routers"
import { approvalsRouter } from "@/features/approvals/server/routers"
import { assetsRouter } from "@/features/assets/server/routers"
import { billingRouter } from "@/features/billing/server/routers"
import { notificationsRouter } from "@/features/notifications/server/routers"
import { announcementsRouter } from "@/features/notifications/server/admin-routers"
import { codeRouter } from "@/features/executions/server/code-router"
import { learningRouter } from "@/features/learning/server/routers"
import { languagesRouter } from "@/features/languages/server/routers"
import { codebasesRouter } from "@/features/codebases/server/routers"
import { pikaRouter } from "@/features/pika/server/routers"
import { filesRouter } from "@/features/documents/server/routers"
import { questsRouter } from "@/features/quests/server/routers"
import { keeperRouter } from "@/features/keeper/server/routers"
import { moneyRouter } from "@/features/money/server/routers"
import { computersRouter } from "@/features/computers/server/routers"
import { pagesRouter } from "@/features/sidebar/server/routers"

export const appRouter = createTRPCRouter({
  workflows: workflowsRouter,
  credentials: credentialsRouter,
  admin: adminRouter,
  profile: profileRouter,
  executions: executionsRouter,
  explore: exploreRouter,
  people: peopleRouter,
  feedback: feedbackRouter,
  waitlist: waitlistRouter,
  approvals: approvalsRouter,
  assets: assetsRouter,
  billing: billingRouter,
  notifications: notificationsRouter,
  announcements: announcementsRouter,
  code: codeRouter,
  learning: learningRouter,
  languages: languagesRouter,
  codebases: codebasesRouter,
  pika: pikaRouter,
  files: filesRouter,
  quests: questsRouter,
  keeper: keeperRouter,
  money: moneyRouter,
  computers: computersRouter,
  pages: pagesRouter,
})

// export type definition of API
export type AppRouter = typeof appRouter
