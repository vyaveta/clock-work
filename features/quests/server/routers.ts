import z from "zod"
import { isTimeZone } from "@/features/executions/components/google-calendar/time"
import { linkToSession } from "@/features/notifications/server/devices"
import { createTRPCRouter, pageProcedure } from "@/trpc/init"
import { timeShape } from "../lib/draft"
import { chooseDevices, devicesOf } from "./devices"
import { questsOverview } from "./overview"
import { saveSettings } from "./service"

/** What the app itself knows about someone's quests. Whatever goes to their own database is a route handler instead. */

const ids = z.array(z.string().min(1).max(200)).max(60)

export const questsRouter = createTRPCRouter({
  overview: pageProcedure("/campaigns/quests").query(({ ctx }) =>
    questsOverview(ctx.auth.user.id)
  ),

  saveSettings: pageProcedure("/campaigns/quests")
    .input(
      z.object({
        zone: z.string().max(60).refine(isTimeZone).nullable(),
        morning: timeShape.nullable(),
        evening: timeShape.nullable(),
        timed: z.boolean(),
        calendar: z
          .object({
            id: z.string().min(1).max(300),
            name: z.string().max(300),
          })
          .nullable(),
        autoCalendar: z.boolean(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      await saveSettings(ctx.auth.user.id, input)
      return input
    }),

  /** Where they are signed in, and which of those devices get reminders. */
  devices: pageProcedure("/campaigns/quests").query(({ ctx }) =>
    devicesOf(ctx.auth.user.id, ctx.auth.session.id)
  ),

  chooseDevices: pageProcedure("/campaigns/quests")
    .input(z.object({ all: z.boolean(), sessions: ids, subscriptions: ids }))
    .mutation(async ({ ctx, input }) => {
      await chooseDevices(ctx.auth.user.id, input)
      return devicesOf(ctx.auth.user.id, ctx.auth.session.id)
    }),

  /** Tells which sign-in the push address of this browser belongs to. */
  linkDevice: pageProcedure("/campaigns/quests")
    .input(z.object({ endpoint: z.string().min(1).max(2000) }))
    .mutation(async ({ ctx, input }) => ({
      linked: await linkToSession(
        ctx.auth.user.id,
        input.endpoint,
        ctx.auth.session
      ),
    })),
})
